import { randomBytes } from 'crypto'
import { kunS3PublicUrl } from '~/config/env.public'
import { deleteFileFromS3 } from '~/lib/s3'
import { kunLog } from '~/lib/log.server'
import { acquireKvLock, releaseKvLock } from '~/lib/redis'
import { prisma } from '~/prisma/index'
import type { KunTx } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { lockPatchRows } from '~/server/db/locks'
import {
  enqueueS3Deletion,
  kickS3DeletionDrain
} from '~/server/storage/s3Outbox'
import {
  consumeStagedUpload,
  discardStagedUpload,
  promoteStagedObject,
  readUploadToken,
  verifyStagedObject
} from '~/server/storage/stagedUpload'
import { recordKunChanges } from '~/server/cache/publish'
import { invalidateUserSession } from '~/server/auth/sessionCache'
import {
  RESOURCE_DAILY_UPLOAD_LIMIT_ERROR,
  RESOURCE_DAILY_UPLOAD_LIMIT_MB,
  RESOURCE_S3_COPY_TIMEOUT_MS,
  RESOURCE_S3_HEAD_TIMEOUT_MS
} from '~/constants/resource'
import { RESOURCE_STATUS } from '~/constants/contentStatus'
import { buildResourceCommentLinkPrefix } from '~/utils/patch/patchLink'

// 锁要盖住锁内全部带墙钟上限的 S3 调用: 暂存对象的 HEAD、复制、转正后的 HEAD, 任何一个
// 上限调大, 租期跟着变。另加的 15 秒是给 Redis 与额度更新的余量, 这两步自己没有墙钟上限
// (额度更新可能要等 user 行锁): 租期到了绑定还没走完时, 同一枚令牌的另一次绑定进得来,
// 那时由 consumeStagedUpload 对令牌的原子认领保证只有一次转正算数
const BIND_LOCK_TTL_SECONDS =
  Math.ceil(
    (RESOURCE_S3_COPY_TIMEOUT_MS + 2 * RESOURCE_S3_HEAD_TIMEOUT_MS) / 1000
  ) + 15

export const bindUploadedResource = async (
  patchId: number,
  token: string,
  uid: number
) => {
  const lockKey = `upload-bind:${token}`
  const lockToken = await acquireKvLock(lockKey, BIND_LOCK_TTL_SECONDS)
  if (!lockToken) {
    return '该上传 token 正在被处理, 请稍后再试'
  }

  try {
    const meta = await readUploadToken(token, uid)
    if (typeof meta === 'string') {
      return meta
    }
    const verified = await verifyStagedObject(token, meta)
    if (typeof verified === 'string') {
      return verified
    }
    const actualSize = verified.size
    const fileSizeMB = Number((actualSize / (1024 * 1024)).toFixed(3))
    const quota = await prisma.user.updateMany({
      where: {
        id: uid,
        daily_upload_size: {
          lte: RESOURCE_DAILY_UPLOAD_LIMIT_MB - fileSizeMB
        }
      },
      data: { daily_upload_size: { increment: fileSizeMB } }
    })
    if (quota.count === 0) {
      await discardStagedUpload(token, meta)
      return RESOURCE_DAILY_UPLOAD_LIMIT_ERROR
    }

    const segment = randomBytes(32).toString('hex')
    const finalKey = `patch/${patchId}/resource/${segment}/${meta.fileName}`
    try {
      await promoteStagedObject(meta, finalKey)
      await consumeStagedUpload(token, meta)
    } catch (error) {
      // 复制结果不确定：S3 可能已完成 CopyObject 但响应超时/中断，留下无 DB 引用的
      // finalKey 孤儿 (随机段, 重试会生成新 key 使其永久泄漏)。DeleteObject 幂等
      // (未创建则 no-op)：即时清理；即时删除亦失败时入删除写出箱由 worker 兜底重试
      await deleteFileFromS3(finalKey).catch(() =>
        enqueueS3Deletion(prisma, [finalKey]).catch((cleanupError) =>
          kunLog(
            's3.orphan_left',
            { via: 'resource.bind_rollback', key: finalKey },
            cleanupError
          )
        )
      )
      await prisma.user
        .updateMany({
          where: {
            id: uid,
            daily_upload_size: { gte: fileSizeMB }
          },
          data: { daily_upload_size: { decrement: fileSizeMB } }
        })
        .catch((refundError) =>
          kunLog(
            'upload.quota_refund_failed',
            { uid, mb: fileSizeMB },
            refundError
          )
        )
      throw error
    }
    await invalidateUserSession(uid)

    const downloadLink = `${kunS3PublicUrl()!}/${finalKey}`
    return { downloadLink, s3Key: finalKey, size: actualSize }
  } finally {
    await releaseKvLock(lockKey, lockToken).catch(() => undefined)
  }
}

// 删除资源前调用 (评论行尚存时, 资源行已锁住): FK 级联只会删掉该资源评论的 patch_comment 行,
// 评论区站内信 (评论/点赞/提及, link 均为资源页 ?commentId= 前缀) 不会随级联清理, 在这里删。
// 返回这些资源下的评论 id: 评论的待裁决审核任务与申诉由调用方在资源行删除之后按它清
// (LOCK_PROTOCOL 规则 S: 评论行先于它的任务与申诉)。调用方 (planResourceRemoval) 已经锁住
// 资源行与它下面的评论行: 新的资源评论插不进来, 这份 id 在删除之前不会变。
// 评论举报外键是 SET NULL: 调用方须在资源行删除后 deleteOrphanReports('comment')
// 清理级联置空的孤儿 (保持全站「内容行→举报行」锁序)
// 接受 id 数组: 管理端批量删除在一个事务里清理整批, 取代逐资源 N+1
// (user_message.link 无索引, 前缀删除是全表扫描, 合并成一条 OR 只扫一遍)
export const cleanupResourceCommentNotifications = async (
  tx: KunTx,
  resourceId: number | number[]
): Promise<number[]> => {
  const resourceIds = Array.isArray(resourceId) ? resourceId : [resourceId]
  const resources = await tx.patch_resource.findMany({
    where: { id: { in: resourceIds }, comment: { some: {} } },
    select: {
      id: true,
      patch: { select: { unique_id: true } },
      comment: { select: { id: true } }
    }
  })
  if (resources.length === 0) {
    return []
  }

  await tx.user_message.deleteMany({
    where: {
      OR: resources.map((resource) => ({
        link: {
          startsWith: buildResourceCommentLinkPrefix(
            resource.patch.unique_id,
            resource.id
          )
        }
      }))
    }
  })
  return resources.flatMap((resource) =>
    resource.comment.map((comment) => comment.id)
  )
}

// 把一批对象存储链接的对象入删除写出箱。client 传业务删除所在事务的 tx，使删除意图与
// 行删除原子提交——取代原「提交后 Promise.all 删 S3、崩溃即丢失」的不可恢复路径；实际删除
// 交由单一消费者 drainS3DeletionOutbox 幂等重试。
// 对象的 key 只取链接行的 s3_key: 绑定上传时写下, 直传之前的历史行已回填 (T08)。从地址与
// hash 拼 key 的旧公式已删, 没有 key 的行入不了队 —— 对象留在桶里并记一条日志, 不会去删
// 一个猜出来的 key
export const enqueueResourceLinkDeletions = async (
  client: KunTx,
  links: ReadonlyArray<{ s3Key: string }>
) => {
  const keys = links.flatMap((link) => (link.s3Key ? [link.s3Key] : []))
  if (keys.length < links.length) {
    kunLog('s3.link_without_key', { count: links.length - keys.length })
  }
  await enqueueS3Deletion(client, keys)
}

// bind 成功后未落库即失败 (阶段一早退 / 事务回滚): 已复制的 finalKey 无 DB 引用,
// staging 与 token 已删使重试无法复用, 随机段无法重建, 不清理即成永久孤儿
// (正式资源同前缀, 不能靠 lifecycle 兜底). 用顶层 prisma 入删除出箱后即时踢 drain,
// 与 update 事务内冲突分支的清理对称; 入队失败自吞, 不遮蔽调用方正在返回的业务错误
export const abandonBoundResourceObjects = async (
  bound: ReadonlyArray<{ s3Key: string }>
) => {
  if (bound.length === 0) {
    return
  }
  try {
    await enqueueResourceLinkDeletions(prisma, bound)
  } catch {
    return
  }
  kickS3DeletionDrain()
}

export const sanitizeResourceLinksForAuditLog = <
  L extends {
    content?: string
    password?: string
    code?: string
    hash?: string
    s3_key?: string
  }
>(
  links: L[] | undefined | null
): Omit<L, 'content' | 'password' | 'code' | 'hash' | 's3_key'>[] => {
  if (!links) {
    return []
  }
  return links.map(({ content, password, code, hash, s3_key, ...rest }) => rest)
}

const recalcPatchTypeLocked = async (
  patchId: number,
  tx: KunTx
): Promise<string> => {
  // patch 行锁是这份聚合唯一的互斥量: 它使同一 patch 的「读全部可见资源 → 写
  // type/language/platform」原子化, 消除重叠事务 (审核重叠批次、管理员与用户并发操作) 的
  // 丢更新。必须是第一条语句: 先读后锁的话, 两个重叠的事务各自读到对方提交之前的资源集。
  // 调用方若在此之前改过资源的 status / 删过公开资源, 计数触发器已经拿到这把锁, 这里只是重入
  await lockPatchRows(tx, [patchId])

  const resources = await tx.patch_resource.findMany({
    where: { patch_id: patchId, status: RESOURCE_STATUS.public },
    select: { type: true, language: true, platform: true }
  })

  const types = [...new Set(resources.flatMap((r) => r.type))]
  const languages = [...new Set(resources.flatMap((r) => r.language))]
  const platforms = [...new Set(resources.flatMap((r) => r.platform))]

  const patch = await tx.patch.update({
    where: { id: patchId },
    data: {
      type: { set: types },
      language: { set: languages },
      platform: { set: platforms }
    },
    select: { unique_id: true }
  })

  // 缓存失效移出事务: 事务内删 Redis 会 (1) 提交前失效、并发读回填旧值、提交后无二次
  // 删致旧值滞留至 TTL; (2) Redis 故障回滚本应只依赖 PostgreSQL 的写入. 返回 unique_id
  // 交由调用方在事务提交后 best-effort 失效
  return patch.unique_id
}

// 现有调用方全部在事务内 (审核 apply / 申诉 / 资源增删改 / 管理端), 传入其 tx: 锁随该
// 事务提交释放, 且重算参与调用方事务、能见其未提交的资源改动. 不传 tx 时自开事务兜底.
// tx 必须是交互事务客户端: 顶层 prisma 虽能过类型检查 (结构超集), 但行锁会落在自动提交的
// 连接上、语句结束即释放; lockPatchRows 对此直接抛错 (server/db/locks.ts 的 assertInteractiveTx)
export const recalcPatchType = async (
  patchId: number,
  tx?: KunTx
): Promise<string> => {
  if (!tx) {
    // 不传 tx 的兜底: 自开事务, 提交后再失效缓存 (与传 tx 时调用方报告的 patch 变更等价)
    const result = await kunTx('patch.recalcType', async (ctx) => {
      const uniqueId = await recalcPatchTypeLocked(patchId, ctx.tx)
      recordKunChanges(ctx, [{ kind: 'patch', patchId, uniqueId }])
      return { uniqueId }
    })
    // 回调里没有 fail, 走不到字符串结果
    if (typeof result === 'string') {
      throw new Error(result)
    }
    return result.uniqueId
  }
  // 传 tx: 返回 unique_id, 调用方用它报告 patch 变更 (recordKunChanges), 由规划器在提交后失效
  return recalcPatchTypeLocked(patchId, tx)
}
