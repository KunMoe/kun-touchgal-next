import type { NextConfig } from 'next'

// 图片优化端点 /_next/image 是关着的: next.config.ts 的 images 段原样取这个对象 (规则独立成模块供测试
// 断言, next.config.ts 引入 dotenv-check 带副作用)。unoptimized 为真时 Next 对这个地址一律回 404,
// next/image 直接输出原图的地址。
//
// 为什么不留着它: 这个端点匿名可达 (proxy.ts 的 matcher 不含它), 在 Cloudflare 上不进边缘缓存; 每个
// 没见过的缓存键都要解码、编码、写盘一次, 而键里是 url 参数的原文。把能进优化器的地址收成名单
// (localPatterns 逐条带 search: ''、不写 remotePatterns) 这条路试过, 关不住 (Next 16.5.0, 2026-12-13
// 在生产构建上逐条实测):
// - 名单匹配的是规范化之后的路径, 缓存键与取图用的是原文: 同一张图换一种写法就是一个新键
// - 优化器跟随站内重定向时不再对照名单: 名单之外的 public 文件照样被取来编码 (1920×1080 的公告横幅
//   一次约 780 毫秒), 写法没有个数上限
// 磁盘缓存不写上限时每个进程各取可用空间的一半, 16 个实例各记各的账。
//
// 关掉的代价很小: 站内经 next/image 的本地图只有 logo、空状态图与 toast 头像, 都是 20 KB 以内的 WebP,
// 原图直出即可; 远程图 (首页轮播、作品封面) 本来就带 unoptimized、不经这个端点。
// 要重新打开, 先解决上面两条 (名单要落在 url 参数的原文上, 配置层做不到), 并显式写
// maximumDiskCacheSize; 发布链的金丝雀 (scripts/release/smoke.ts) 期望这个地址回 404, 一起改
export const kunImagesConfig: NonNullable<NextConfig['images']> = {
  unoptimized: true
}
