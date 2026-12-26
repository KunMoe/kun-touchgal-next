import { createHash } from 'crypto'
import { dirname } from 'path'
import { S3Client } from '@aws-sdk/client-s3'
import { readFile, rm } from 'fs/promises'
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

export const s3 = new S3Client({
  endpoint: process.env.KUN_VISUAL_NOVEL_S3_STORAGE_ENDPOINT!,
  region: process.env.KUN_VISUAL_NOVEL_S3_STORAGE_REGION!,
  credentials: {
    accessKeyId: process.env.KUN_VISUAL_NOVEL_S3_STORAGE_ACCESS_KEY_ID!,
    secretAccessKey: process.env.KUN_VISUAL_NOVEL_S3_STORAGE_SECRET_ACCESS_KEY!
  },
  forcePathStyle: true,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  // 全局兜底: connectionTimeout 覆盖连不上, socketTimeout 覆盖连上后 S3 黑洞 (长时间
  // 不吐数据). 刻意不设 requestTimeout —— 该版本 (client-s3 3.1030) 的 requestTimeout
  // 是整请求的墙钟总时长且需 throwOnRequestTimeout 才中断, 会误杀 server 端大文件上传;
  // 需要墙钟上限的调用方 (moderation get/copy、resource copy) 自带 per-call
  // AbortSignal.timeout, 与此处独立叠加, 取先触发者
  requestHandler: {
    connectionTimeout: 5_000,
    socketTimeout: 60_000
  }
})

const Bucket = process.env.KUN_VISUAL_NOVEL_S3_STORAGE_BUCKET_NAME!

// 只写服务端自己编码的图片 (server/image/pipeline.ts)。类型必填, 按编码结果写: 存成二进制流的图片在
// 页面里照样显示, 直接打开它的地址却会变成下载。只列编码器会产出的类型; 上传者决定字节的资源文件不走
// 这里, 它们一律是二进制流加 attachment (promoteObject)
export const uploadImageToS3 = async (
  key: string,
  fileBuffer: Buffer,
  contentType: 'image/avif'
) => {
  const uploadCommand = new PutObjectCommand({
    Bucket: process.env.KUN_VISUAL_NOVEL_S3_STORAGE_BUCKET_NAME!,
    Key: key,
    Body: fileBuffer,
    ContentType: contentType
  })
  await s3.send(uploadCommand)
}

export const uploadFileToS3 = async (key: string, filePath: string) => {
  const fileBuffer = await readFile(filePath)
  const uploadCommand = new PutObjectCommand({
    Bucket: process.env.KUN_VISUAL_NOVEL_S3_STORAGE_BUCKET_NAME!,
    Key: key,
    Body: fileBuffer,
    ContentType: 'application/octet-stream'
  })
  await s3.send(uploadCommand)

  const folderPath = dirname(filePath)
  await rm(folderPath, { recursive: true, force: true })
}

export const getFileFromS3 = async (key: string, abortSignal?: AbortSignal) => {
  const res = await s3.send(new GetObjectCommand({ Bucket, Key: key }), {
    abortSignal
  })
  const bytes = await res.Body?.transformToByteArray()
  if (!bytes) {
    throw new Error(`Empty S3 object body for key: ${key}`)
  }
  return Buffer.from(bytes)
}

export const deleteFileFromS3 = async (key: string) => {
  const deleteCommand = new DeleteObjectCommand({
    Bucket: process.env.KUN_VISUAL_NOVEL_S3_STORAGE_BUCKET_NAME!,
    Key: key
  })
  await s3.send(deleteCommand)
}

// 一次请求删一批对象 (协议上限 1000 个)。deleted 只含应答里写明已删的 key: 单个 key 失败、应答漏了它
// 的都不在里面, 由调用方另行处理; errorCodes 是应答里单个 key 的错误码 (去重)。整个请求失败照常抛出。
// 这个操作必须带请求体的校验头, SDK 只会发 x-amz-checksum-crc32 (requestChecksumCalculation 管不到
// 必须带的操作), 而 S3 兼容存储不一定认得; 这里换成 2025 年之前的 SDK 一直在发的
// Content-MD5, 做法照 SDK 仓库的 supplemental-docs/MD5_FALLBACK.md。中间件只挂在这一条命令上
export const deleteFilesFromS3 = async (keys: string[]) => {
  const command = new DeleteObjectsCommand({
    Bucket,
    Delete: { Objects: keys.map((key) => ({ Key: key })) }
  })
  command.middlewareStack.add(
    (next) => (args) => {
      const outgoing = args.request as {
        headers: Record<string, string>
        body: string
      }
      for (const name of Object.keys(outgoing.headers)) {
        if (/^x-amz-(sdk-)?checksum-/i.test(name)) {
          delete outgoing.headers[name]
        }
      }
      outgoing.headers['content-md5'] = createHash('md5')
        .update(outgoing.body)
        .digest('base64')
      return next(args)
    },
    // SDK 的校验中间件在 build 步、默认优先级: 同一步里 low 排在它之后, 签名在下一步
    { name: 'kunContentMd5Middleware', step: 'build', priority: 'low' }
  )
  const { Deleted = [], Errors = [] } = await s3.send(command)
  return {
    deleted: new Set(Deleted.flatMap(({ Key }) => Key ?? [])),
    errorCodes: [...new Set(Errors.map(({ Code }) => Code ?? 'Unknown'))]
  }
}

// 资源直传的写入端。Content-Type 进签名: 核验签名的存储会拒绝换了类型的 PUT, 暂存对象的类型
// 因此只能是这里声明的那个 (存储是否核验用 scripts/probeStagedUploadBoundary.ts 查)。
// 预签名器默认把 content-type 排除在签名之外, 要显式列为可签名
export const presignPutObject = (
  key: string,
  contentLength: number,
  expiresIn = 2 * 60 * 60
) =>
  getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket,
      Key: key,
      ContentLength: contentLength,
      ContentType: 'application/octet-stream'
    }),
    { expiresIn, signableHeaders: new Set(['content-type']) }
  )

export const headObject = (key: string, abortSignal?: AbortSignal) =>
  s3.send(new HeadObjectCommand({ Bucket, Key: key }), { abortSignal })

// 原样继承源对象的元数据, 留给头像留档与审核落地 (源对象由服务端写入)
export const copyObject = (
  srcKey: string,
  dstKey: string,
  abortSignal?: AbortSignal
) =>
  s3.send(
    new CopyObjectCommand({
      Bucket,
      CopySource: `${Bucket}/${encodeURI(srcKey)}`,
      Key: dstKey
    }),
    { abortSignal }
  )

// 资源直传的转正端。源对象由上传者写入, 目标对象的元数据不继承它, 由这里重写:
// 一律按附件下载的二进制流
export const promoteObject = (
  srcKey: string,
  dstKey: string,
  abortSignal?: AbortSignal
) =>
  s3.send(
    new CopyObjectCommand({
      Bucket,
      CopySource: `${Bucket}/${encodeURI(srcKey)}`,
      Key: dstKey,
      MetadataDirective: 'REPLACE',
      ContentType: 'application/octet-stream',
      ContentDisposition: 'attachment'
    }),
    { abortSignal }
  )
