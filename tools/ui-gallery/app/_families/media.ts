// 第二批各族共用的图片。对照页没有 public/ (站点的 /logo.webp、/touchgal.avif 在这里取不到),
// 也不连外网, 图都是本地的 data URL: 不发请求, 两次截图拿到的是同一张。写明 width / height:
// KunImage 以探测图的 naturalWidth 判断加载完成, 没有固有尺寸的 SVG 在那一步可能读成 0
const svg = (width: number, height: number, body: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
  )}`

// 头像 (与 basic.tsx 的头像同一张图)
export const GALLERY_AVATAR_SRC = svg(
  64,
  64,
  '<rect width="64" height="64" fill="#7dd3fc"/><circle cx="32" cy="26" r="12" fill="#f0abfc"/><rect x="12" y="42" width="40" height="22" rx="11" fill="#a78bfa"/>'
)

// 站点标志 (/logo.webp 的替身): 透明底, 看得出 bg-transparent 是否生效
export const GALLERY_LOGO_SRC = svg(
  64,
  64,
  '<circle cx="32" cy="32" r="26" fill="#f472b6"/><circle cx="32" cy="32" r="12" fill="#fde68a"/>'
)

// 游戏封面 (16:9)
export const GALLERY_BANNER_SRC = svg(
  320,
  180,
  '<rect width="320" height="180" fill="#bae6fd"/><rect x="24" y="96" width="272" height="60" rx="12" fill="#818cf8"/><circle cx="250" cy="52" r="28" fill="#fcd34d"/><rect x="24" y="28" width="150" height="20" rx="10" fill="#f9a8d4"/>'
)

// 封面加载失败之后换上的默认图 (/touchgal.avif 的替身)
export const GALLERY_FALLBACK_SRC = svg(
  320,
  180,
  '<rect width="320" height="180" fill="#e4e4e7"/><circle cx="160" cy="90" r="40" fill="#f472b6"/><circle cx="160" cy="90" r="18" fill="#fde68a"/>'
)

// 对照页服务器上不存在的地址: 加载失败, 走 onError 与回退样式
export const GALLERY_BROKEN_SRC = '/__gallery_missing_banner.png'

// 永远加载不完的地址: shoot.mjs 经 CDP 的 Fetch 把发往这个主机的请求扣住、不放行, 图片停在加载中
// (骨架屏)。pageReady 不等这个主机上的图
export const GALLERY_HOLD_SRC = 'http://gallery-hold.invalid/banner.png'
