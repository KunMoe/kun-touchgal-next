import type { CSSProperties, ReactNode } from 'react'

// shoot.mjs 会逐个截的交互态。静止态总是截。
// open: 键盘聚焦后按 openKeys (缺省 ArrowDown) 展开弹层, 截图范围是格子与弹层的并集
// click: 在目标上真的点一下 (只放行这一下的点击, 剪贴板写入直接成功), 截点击之后的样子 (复制按钮的「已复制」;
// 菜单与气泡用鼠标打开之后的样子)
// overlay-hover: 同 click 先用鼠标打开弹层, 再把鼠标移到弹层里 overlayTarget 选中的元素上 (菜单行的悬停态)
export type GalleryState =
  'hover' | 'press' | 'focus' | 'open' | 'click' | 'overlay-hover'

// 一格 = 一种真实用法。数据只有这几项, 页面按表渲染
export interface GalleryCase {
  id: string
  node: ReactNode
  // 单元格宽度 (px)。窄屏 390 的视口里也要放得下, 不超过 360
  width?: number
  // 单元格内边距 (px): 阴影、焦点环画在组件盒子之外, 要留在截图范围里
  padding?: number
  // 单元格的最小高度 (px, 含内边距)。截图范围是格子与弹层的并集: 打开的菜单 / 气泡伸出格子就会带进
  // 下面别的格子与标题, 给格子留出弹层的高度, 弹层落在自己格子的范围里
  height?: number
  states?: readonly GalleryState[]
  // 悬停 / 按下对着的元素 (格子里的 CSS 选择器)。不写时 shoot.mjs 取第一个没禁用的可交互元素
  target?: string
  // 每个状态在交互之后、截图之前再等多久 (ms)。等的是逐帧采样看不出还没来的变化: 带 delay 的提示
  // 要等 delay 过去才打开, v2 分页的高亮要等 IntersectionObserver 报告进入视口之后才就位
  waitMs?: number
  // 聚焦态在 Tab 进格子之后再依次按的键 (shoot.mjs 的 KEYS 里的名字): 表格里焦点要用方向键、End
  // 才走得到行头、行里的按钮与勾选框
  keys?: readonly string[]
  // open 态在 Tab 进格子之后按的键, 不写时是 ArrowDown (下拉与菜单打开)。菜单打开之后要把键盘焦点
  // 移到别的行就接着按 ArrowDown
  openKeys?: readonly string[]
  // overlay-hover 态鼠标移到的弹层元素: CSS 选择器, 或「选择器|文字」(文字包含它的第一个)。
  // 按角色与文字找 ([role^="menuitem"]|退出登录), 不依赖组件库自己的 DOM 结构
  overlayTarget?: string
  // 交互之后等弹层停稳, 再让 react-aria 按停稳的几何重新定位一次 (shoot.mjs 的 remeasure)。定位浮层
  // (菜单、气泡、自动完成) 写: 它们在进场动画途中量位置, 不重新量时停下的位置随时机差 1px
  remeasure?: boolean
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
// viewports: 这一页只在这几种视口下截 (形如 '390x844'), 不写时每种都截。组件的样子随视口断点变、
// 别的视口下截到的不是要看的东西时写 (顶栏的菜单开关只在窄屏显示)
export const GalleryCells = ({
  family,
  groups,
  viewports
}: {
  family: string
  groups: readonly GalleryGroup[]
  viewports?: readonly string[]
}) => (
  <main className="gallery-page" data-viewports={viewports?.join(',')}>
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
              padding: item.padding ?? 16,
              minHeight: item.height
            }
            return (
              <figure key={item.id} className="gallery-item">
                <figcaption className="gallery-caption" tabIndex={-1}>
                  {group.key}/{item.id}
                </figcaption>
                <div
                  data-cell={`${family}/${group.key}/${item.id}`}
                  data-states={item.states?.join(',') ?? ''}
                  data-target={item.target}
                  data-wait-ms={item.waitMs}
                  data-keys={item.keys?.join(',')}
                  data-open-keys={item.openKeys?.join(',')}
                  data-overlay-target={item.overlayTarget}
                  data-remeasure={item.remeasure ? '' : undefined}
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
