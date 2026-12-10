import type { CSSProperties, ReactNode } from 'react'

// shoot.mjs 会逐个截的交互态。静止态总是截。
// open: 键盘聚焦后按空格展开 (下拉的列表框), 截图范围是格子与弹层的并集
export type GalleryState = 'hover' | 'press' | 'focus' | 'open'

// 一格 = 一种真实用法。数据只有这几项, 页面按表渲染
export interface GalleryCase {
  id: string
  node: ReactNode
  // 单元格宽度 (px)。窄屏 390 的视口里也要放得下, 不超过 360
  width?: number
  // 单元格内边距 (px): 阴影、焦点环画在组件盒子之外, 要留在截图范围里
  padding?: number
  states?: readonly GalleryState[]
}

export interface GalleryGroup {
  // 进 data-cell 与输出路径 (<family>/<key>/<id>), 一个 family 里不重复
  key: string
  title: string
  cases: readonly GalleryCase[]
}

export const BUTTON_STATES = ['hover', 'press', 'focus'] as const

// 每格外面是说明文字 (tabIndex=-1, 不在 Tab 序列里): shoot.mjs 先把焦点放在它上面再按 Tab,
// 焦点于是以键盘方式落进格子里的第一个可聚焦元素 (focus-visible), 不靠脚本 focus()
export const GalleryCells = ({
  family,
  groups
}: {
  family: string
  groups: readonly GalleryGroup[]
}) => (
  <main className="gallery-page">
    <h1>{family}</h1>
    {groups.map((group) => (
      <section key={group.title}>
        <h2>
          {group.key} — {group.title}
        </h2>
        <div className="gallery-grid">
          {group.cases.map((item) => {
            const style: CSSProperties = {
              width: item.width ?? 320,
              padding: item.padding ?? 16
            }
            return (
              <figure key={item.id} className="gallery-item">
                <figcaption className="gallery-caption" tabIndex={-1}>
                  {group.key}/{item.id}
                </figcaption>
                <div
                  data-cell={`${family}/${group.key}/${item.id}`}
                  data-states={item.states?.join(',') ?? ''}
                  style={style}
                >
                  {item.node}
                </div>
              </figure>
            )
          })}
        </div>
      </section>
    ))}
  </main>
)
