import * as z from 'zod'
// 相对导入: 本文件经 dotenv-check 进入 next.config.ts 的加载链, 不解析 ~ 别名
import { kunOptionalWebUrlSchema, kunWebUrlSchema } from './env-url'

// 环境变量按「值在什么时候生效」分三类 (T61), 每一类只在它生效的那个时机校验:
// - public: NEXT_PUBLIC_* 在构建期按字面拼写内联进客户端与服务端的包, 运行期的进程环境不再参与。
//   只由 config/env.public.ts 读
// - build: 只有 next.config.ts 在构建或起 dev 时读
// - server: 运行期每个进程从自己的环境里读 (生产上是发布自带的 .env)。构建期校验一次,
//   进程启动时由 config/env.server.ts 的 assertServerEnv 再校验一次
// 下面的 envSchema 是三类合并 (构建期的闸门, dotenv-check 用); 运行期的闸门只解析 server 各组。
// 两边的规则出自同一批 shape 与同一个 refine 函数: 运行期能拒掉的, 构建期一定也拒
// (validations/__tests__/env-schema.test.ts 钉住), 不要给某一组单独加只在运行期生效的规则

export const publicEnvShape = {
  // DEV 地址只在 dev 下当部署源 (config/env.public.ts 的 kunSiteOrigin), 生产允许缺失或留空;
  // dev 下必填由下方 superRefine 兜住。生产上配了的话它照样进 CSRF 白名单
  // (kunConfiguredSiteOrigins 不分环境): 不要在生产的 .env 里留一个摆设值
  NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV: kunOptionalWebUrlSchema,
  NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD: kunWebUrlSchema,
  NEXT_PUBLIC_KUN_VISUAL_NOVEL_S3_STORAGE_URL: z.string()
}

export const buildEnvShape = {
  // 本地 A/B 用的两个开关, 部署链不注入: 构建目录 (next.config.ts) 与跳过构建的类型检查
  // (scripts/buildTypecheck.ts)。后者的脚本自己不读 .env (与 scripts/postbuild.ts 读构建目录一样),
  // 本地写在命令行前缀上; deploy:build 会把检出 .env 里的值带进构建, 生产的 .env 不要写它
  KUN_NEXT_DIST_DIR: z.string().optional(),
  KUN_DEPLOY_BUILD_SKIP_CHECKS: z.string().optional()
}

const redisEnvShape = {
  REDIS_HOST: z.string(),
  // 只收十进制数字。0 不拒: 它是合法的整数, 连不连得上与写错端口一样只有连接时才知道;
  // 单测的基线就用它保证连不上任何 Redis (vitest.config.ts)
  REDIS_PORT: z
    .string()
    .regex(/^\d+$/, 'REDIS_PORT 必须是十进制数字')
    .transform(Number)
    .pipe(z.number().max(65535, 'REDIS_PORT 不得大于 65535')),
  REDIS_PASSWORD: z.string().optional()
}

const authEnvShape = {
  JWT_ISS: z.string(),
  JWT_AUD: z.string(),
  JWT_SECRET: z.string(),
  KUN_TWO_FACTOR_BACKUP_PEPPER: z.string().min(32),
  // TOTP 种子落库加密的 KEK (server/auth/secondFactor.ts)。丢失或改动后已加密的种子都校验不了
  // (只能用备份码登录或由管理员关闭 2FA), 不支持轮换, 务必离线备份; 不要与 OIDC_SECRET_ENC_KEY 同值
  KUN_TWO_FACTOR_SECRET_ENC_KEY: z.string().min(32),
  KUN_CAP_SECRET: z.string().min(32)
}

const oidcEnvShape = {
  OIDC_ISSUER: z.string().url().optional(),
  OIDC_JWKS: z.string().optional(),
  OIDC_COOKIE_KEYS: z.string().optional(),
  OIDC_SECRET_ENC_KEY: z.string().optional()
}

// OIDC 启用（配置了签名密钥 OIDC_JWKS）时，client_secret 加密 KEK 必填：迁移把密文落库后，
// 一旦 KEK 缺失 / 改动会导致机密 client 全部 500 且密文不可逆恢复，故启动即 fail-fast。
const refineOidcEnv = (
  value: { OIDC_JWKS?: string; OIDC_SECRET_ENC_KEY?: string },
  ctx: z.RefinementCtx
) => {
  if (value.OIDC_JWKS && !value.OIDC_SECRET_ENC_KEY) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['OIDC_SECRET_ENC_KEY'],
      message:
        'OIDC 已启用（OIDC_JWKS 非空）时 OIDC_SECRET_ENC_KEY 必填，请运行 esno scripts/generateOidcJwks.ts 生成'
    })
  }
}

const emailEnvShape = {
  KUN_VISUAL_NOVEL_EMAIL_FROM: z.string(),
  KUN_VISUAL_NOVEL_EMAIL_HOST: z.string(),
  KUN_VISUAL_NOVEL_EMAIL_ACCOUNT: z.string(),
  KUN_VISUAL_NOVEL_EMAIL_PASSWORD: z.string(),
  KUN_EMAIL_UNSUBSCRIBE_SECRET: z.string().min(32)
}

const imageBedEnvShape = {
  KUN_VISUAL_NOVEL_IMAGE_BED_URL: z.string()
}

const bangumiEnvShape = {
  // Bangumi 的访问令牌: 留空则匿名请求 (只看得到全年龄条目, 其余条目匿名回 404,
  // 抓取提示「Bangumi 暂不可用, 请联系站长」)
  KUN_BANGUMI_TOKEN: z.string().optional()
}

// 每个进程的连接池 (prisma/index.ts)。库地址在下面的 db 组里, 照旧由读取点原样用值
const dbPoolEnvShape = {
  // 这个进程的连接池上限: 一个进程只有一个池, 它最多开这么多条库连接。生产上由
  // ecosystem.config.cjs 按库的连接预算算出来、经 PM2 注入 (PM2 给的值盖过 .env 里写的, 所以不要
  // 写进生产的 .env); 不设时取 10 (dev、构建、esno 脚本)。只收十进制整数 1~50
  KUN_DB_POOL_MAX: z
    .string()
    .regex(/^\d+$/, 'KUN_DB_POOL_MAX 必须是十进制整数')
    .transform(Number)
    .pipe(
      z
        .number()
        .min(1, 'KUN_DB_POOL_MAX 不得小于 1')
        .max(50, 'KUN_DB_POOL_MAX 不得大于 50')
    )
    .optional(),
  // PM2 写给它管的每个进程的身份, 不是站点配置, 不写进 .env: name 是 ecosystem.config.cjs 里的
  // app 名, NODE_APP_INSTANCE 是实例号 (PM2 的 lib/God.js 注入, cluster 模式经
  // lib/ProcessContainer.js、fork 模式经 lib/God/ForkMode.js 进到进程环境)。不在 PM2 下的进程
  // (金丝雀、dev、esno 脚本) 两个都没有。只用来给库连接起 application_name
  name: z.string().optional(),
  NODE_APP_INSTANCE: z.string().optional()
}

// 以下各组的读取点原样用值 (不做类型转换、不带回落), 降级语义 (审核按模型可缺、NextMoe 留空即关闭、
// Meilisearch 未启用回退 basic 引擎) 由读取者自己承载: 只在这里声明、参与两次校验, 不建访问器。
// 迁移的触发条件是某一组的读取点要新增回落或类型转换, 或同一个键在几处读出了不同的含义

const dbEnvShape = {
  KUN_DATABASE_URL: z.string().url()
}

const s3EnvShape = {
  KUN_VISUAL_NOVEL_S3_STORAGE_ACCESS_KEY_ID: z.string(),
  KUN_VISUAL_NOVEL_S3_STORAGE_SECRET_ACCESS_KEY: z.string(),
  KUN_VISUAL_NOVEL_S3_STORAGE_BUCKET_NAME: z.string(),
  KUN_VISUAL_NOVEL_S3_STORAGE_ENDPOINT: z.string(),
  KUN_VISUAL_NOVEL_S3_STORAGE_REGION: z.string()
}

const cloudflareEnvShape = {
  KUN_CF_CACHE_ZONE_ID: z.string(),
  KUN_CF_CACHE_PURGE_API_TOKEN: z.string()
}

const indexNowEnvShape = {
  KUN_VISUAL_NOVEL_INDEX_NOW_KEY: z.string()
}

const nextmoeEnvShape = {
  // NextMoe 开放平台 (/v2/moyu 补丁面): 密钥仅限服务端, 留空即关闭鲲补丁资源查询
  KUN_NEXTMOE_API_BASE: kunWebUrlSchema,
  KUN_NEXTMOE_API_KEY: z.string()
}

const moderationEnvShape = {
  MODERATION_AI_BASE_URL: z.string().url().optional(),
  MODERATION_AI_API_KEY: z.string().optional(),
  MODERATION_AI_TEXT_MODEL: z.string().optional(),
  MODERATION_AI_TEXT_REASONING_EFFORT: z.string().optional(),
  MODERATION_AI_VISION_MODEL: z.string().optional(),
  MODERATION_AI_VISION_REASONING_EFFORT: z.string().optional()
}

const meiliEnvShape = {
  MEILISEARCH_HOST: z.string().url().optional(),
  MEILISEARCH_ADMIN_API_KEY: z.string().optional(),
  KUN_MEILISEARCH_ENABLED: z.enum(['true', 'false']).optional()
}

const runtimeSwitchEnvShape = {
  KUN_ENABLE_CRON: z.enum(['true', 'false']).optional(),
  // 作品详情页的 Redis 缓存, 缺省为 on; off 时每次直接查库 (见 app/api/patch/pageData.ts)
  KUN_PATCH_DETAIL_CACHE: z.enum(['on', 'off']).optional(),
  KUN_VISUAL_NOVEL_TEST_SITE_LABEL: z.string().optional()
}

// 运行期闸门解析的全部分组。前七组带访问器 (config/env.server.ts 的 kunServerEnv): 读取点
// 拿到的是 transform 之后的值, 类型转换与回落只在这里写一次。transform 只输出迁过来的键: 同组里
// 还有三处直读没有迁 (两个按键名读的密钥 KUN_TWO_FACTOR_SECRET_ENC_KEY / KUN_EMAIL_UNSUBSCRIBE_SECRET,
// markdown 缓存拿 REDIS_HOST / REDIS_PORT 当开关), 它们的键照样在这里校验
export const kunServerEnvSchemas = {
  redis: z.object(redisEnvShape).transform((env) => ({
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined
  })),
  auth: z.object(authEnvShape).transform((env) => ({
    jwtSecret: env.JWT_SECRET,
    jwtIss: env.JWT_ISS,
    jwtAud: env.JWT_AUD,
    twoFactorPepper: env.KUN_TWO_FACTOR_BACKUP_PEPPER,
    capSecret: env.KUN_CAP_SECRET
  })),
  oidc: z
    .object(oidcEnvShape)
    .superRefine(refineOidcEnv)
    .transform((env) => ({
      // issuer 必须带 /oidc 前缀; 没配时回退到本地地址 (生产上启用 OIDC 却没配 issuer 的情形
      // 目前不拒, 见 config/oidc.ts)
      issuer: env.OIDC_ISSUER || 'http://127.0.0.1:3000/oidc',
      jwks: env.OIDC_JWKS || undefined,
      cookieKeys: env.OIDC_COOKIE_KEYS || undefined
    })),
  email: z.object(emailEnvShape).transform((env) => ({
    from: env.KUN_VISUAL_NOVEL_EMAIL_FROM,
    // 发信中继的地址, 请求发往它下面的 /api/v1/send/message
    apiBase: env.KUN_VISUAL_NOVEL_EMAIL_HOST,
    account: env.KUN_VISUAL_NOVEL_EMAIL_ACCOUNT,
    password: env.KUN_VISUAL_NOVEL_EMAIL_PASSWORD
  })),
  imageBed: z.object(imageBedEnvShape).transform((env) => ({
    url: env.KUN_VISUAL_NOVEL_IMAGE_BED_URL
  })),
  bangumi: z.object(bangumiEnvShape).transform((env) => ({
    // 空串与只有空白的值当作没配: 空令牌发出去的 `Bearer ` 被 Bangumi 当成无效凭据回 401
    token: env.KUN_BANGUMI_TOKEN?.trim() || null
  })),
  dbPool: z.object(dbPoolEnvShape).transform((env) => ({
    max: env.KUN_DB_POOL_MAX ?? 10,
    pm2Name: env.name || undefined,
    pm2Instance: env.NODE_APP_INSTANCE || undefined
  })),
  db: z.object(dbEnvShape),
  s3: z.object(s3EnvShape),
  cloudflare: z.object(cloudflareEnvShape),
  indexNow: z.object(indexNowEnvShape),
  nextmoe: z.object(nextmoeEnvShape),
  moderation: z.object(moderationEnvShape),
  meili: z.object(meiliEnvShape),
  runtimeSwitch: z.object(runtimeSwitchEnvShape)
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    // 应用运行期不读它, 只有 scripts/taxonomy/verify.ts 拿它拼报告里的链接 (缺了就不带链接)
    KUN_VISUAL_NOVEL_SITE_URL: z.string().url().optional(),
    ...publicEnvShape,
    ...buildEnvShape,
    ...redisEnvShape,
    ...authEnvShape,
    ...oidcEnvShape,
    ...emailEnvShape,
    ...imageBedEnvShape,
    ...bangumiEnvShape,
    ...dbPoolEnvShape,
    ...dbEnvShape,
    ...s3EnvShape,
    ...cloudflareEnvShape,
    ...indexNowEnvShape,
    ...nextmoeEnvShape,
    ...moderationEnvShape,
    ...meiliEnvShape,
    ...runtimeSwitchEnvShape
  })
  .superRefine((value, ctx) => {
    refineOidcEnv(value, ctx)

    // dev 下 DEV 地址是承重值: 缺失会让 kunFetch 拼出 undefined/api/...,
    // 登录重定向 new URL('/login', undefined) 直接 throw, 故启动即 fail-fast
    if (
      value.NODE_ENV === 'development' &&
      !value.NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV'],
        message:
          'NODE_ENV=development 时 NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV 必填'
      })
    }
  })
