import Link from 'next/link'
import { DRAWER_CASE_IDS } from './_families/drawerCases'
import { MODAL_CASE_IDS } from './_families/modalCases'
import { NAVBAR_CASE_IDS } from './_families/navbarCases'
import { GalleryReady } from './_gallery/GalleryReady'
import { GALLERY_CELL_FAMILIES } from './_families/registry'

// 一个地址一种情形、截整个视口的页面: 弹窗、抽屉, 与铺满视口宽的顶栏
const VIEWPORT_PAGES = [
  ...MODAL_CASE_IDS.map((id) => `/modal?case=${id}`),
  ...DRAWER_CASE_IDS.map((id) => `/drawer?case=${id}`),
  ...NAVBAR_CASE_IDS.map((id) => `/navbar?case=${id}`)
]

// 目录页。shoot.mjs 从这里的 [data-page] 链接得到要截的页面清单:
// data-kind="cells" 的页面逐格截, data-kind="viewport" 的页面 (一个地址一种弹窗或顶栏) 截整个视口
export default function GalleryIndex() {
  return (
    <main className="gallery-page gallery-index">
      <h1>组件对照页</h1>
      <h2>逐格</h2>
      <p>
        {GALLERY_CELL_FAMILIES.map((family) => (
          <Link
            key={family}
            href={`/${family}`}
            data-page={`/${family}`}
            data-kind="cells"
          >
            {family}
          </Link>
        ))}
      </p>
      <h2>弹窗、抽屉与顶栏 (截视口)</h2>
      <p>
        {VIEWPORT_PAGES.map((pagePath) => (
          <Link
            key={pagePath}
            href={pagePath}
            data-page={pagePath}
            data-kind="viewport"
          >
            {pagePath.slice(1)}
          </Link>
        ))}
      </p>
      <GalleryReady />
    </main>
  )
}
