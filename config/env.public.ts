// 构建期内联的公开配置 (T61): NEXT_PUBLIC_* 与 NODE_ENV 的唯一读取处。
// 本文件会进客户端的包 (utils/kunFetch.ts 等), 所以:
// - 只写字面拼写的 process.env.NEXT_PUBLIC_X / process.env.NODE_ENV: Next 按这个拼写在构建期替换,
//   解构或动态取键 (process.env[name]) 不会被内联, 浏览器里读到的是 undefined
// - 不导入 zod 与 validations/env-schema (键的有效性由构建期的 dotenv-check 保证), 也不导入
//   config/env.server.ts (__tests__/client-bundle-boundary.test.ts 守着)
// 都是函数、调用时才读: 构建产物里它们是常量; 测试里 vi.stubEnv 之后立刻生效, 不必重新加载模块

export const kunIsDev = () => process.env.NODE_ENV === 'development'

// 本实例的部署源: 浏览器访问这个站点用的地址, dev 取 DEV, 其余 (生产、测试) 取 PROD。
// 原样取配置里的值 (形如 https://www.example.com, 不带末尾斜杠), 不做归一。
// 它不是 config/moyu-moe.ts 的 kunMoyuMoe.domain.main: 那个是品牌的规范域 (canonical、sitemap、
// 邮件落款里「联系我们」的链接), 测试站与镜像站上两者不同。要拼「回到本站」的链接、重定向、
// 请求本站 API 用这里的; 不要再抄一份 NODE_ENV 三元式, 也不要拿 req.url 当基址 (自托管下它的
// 主机是进程的监听地址, 不是站点域名)
export const kunSiteOrigin = () =>
  (kunIsDev()
    ? process.env.NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV
    : process.env.NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD) as string

// 本站的绝对地址。path 以 / 开头
export const kunSiteUrl = (path: string) => new URL(path, kunSiteOrigin())

// DEV 与 PROD 两个地址里配了的那些, 不分当前环境。只给 CSRF 白名单用 (middleware/_csrf.ts):
// 生产上 DEV 允许留空, 所以它不是摆设值也进白名单的口子
export const kunConfiguredSiteOrigins = () =>
  [
    process.env.NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV,
    process.env.NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD
  ].filter((address): address is string => Boolean(address))

// 资源桶的公开地址 (下载链接的前缀)
export const kunS3PublicUrl = () =>
  process.env.NEXT_PUBLIC_KUN_VISUAL_NOVEL_S3_STORAGE_URL
