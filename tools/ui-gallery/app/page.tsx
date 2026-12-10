import Link from 'next/link'
import { MODAL_CASE_IDS } from './_families/modalCases'
import { GalleryReady } from './_gallery/GalleryReady'
import { GALLERY_CELL_FAMILIES } from './_families/registry'

// 目录页。shoot.mjs 从这里的 [data-page] 链接得到要截的页面清单:
// data-kind="cells" 的页面逐格截, data-kind="viewport" 的页面 (一个地址一个弹窗) 截整个视口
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
      <h2>弹窗 (截视口)</h2>
      <p>
        {MODAL_CASE_IDS.map((id) => (
          <Link
            key={id}
            href={`/modal?case=${id}`}
            data-page={`/modal?case=${id}`}
            data-kind="viewport"
          >
            {id}
          </Link>
        ))}
      </p>
      <GalleryReady />
    </main>
  )
}
