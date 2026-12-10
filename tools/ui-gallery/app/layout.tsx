import { GalleryProviders } from './GalleryProviders'
import type { ReactNode } from 'react'
import './gallery.css'

// 固定的「请求时刻」: KunNowProvider 用它算相对时间。对照页要逐像素可复现, 不取当前时间
const GALLERY_NOW = Date.UTC(2026, 0, 1)

// 主题由地址决定 (?theme=dark, 缺省亮色)。只把值写进 next-themes 读的 localStorage 键,
// 给 <html> 加 class 与 color-scheme 的仍是 next-themes 自己 (它的内联脚本排在这一段之后执行),
// 与站点上切换主题走同一条路。要在解析到 body 之前跑完, 所以是 head 里的同步脚本
const THEME_SCRIPT = `try{localStorage.setItem('theme',new URLSearchParams(location.search).get('theme')==='dark'?'dark':'light')}catch(e){}`

export const metadata = { title: 'UI 对照页' }

export default function GalleryLayout({ children }: { children: ReactNode }) {
  return (
    // next-themes 在客户端接管 <html> 的 class, 与站点根布局一样只在根节点放过这一处差异
    <html lang="zh-Hans" suppressHydrationWarning>
      <head>
        <script>{THEME_SCRIPT}</script>
      </head>
      <body>
        <GalleryProviders now={GALLERY_NOW}>{children}</GalleryProviders>
      </body>
    </html>
  )
}
