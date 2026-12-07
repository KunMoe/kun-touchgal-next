import { EditorView, ViewPlugin } from '@codemirror/view'
import type { Extension } from '@codemirror/state'

// 代码编辑器自己不滚动 (theme.ts 让 .cm-scroller 的 overflow 为 visible), 滚动的是页面。
// CodeMirror 的两处默认做法因此落空, 这里补上:
// 1. 把光标、搜索结果滚进视口时, 它只避开自己知道的遮挡 (面板、gutter)。页面顶上 sticky 的
//    顶栏它不知道, 往上跳的结果会停在顶栏下面
// 2. 面板组 (.cm-panels-bottom, 搜索面板在这里) 是 position: sticky; bottom: 0, 靠它贴住可见
//    区域的底边。sticky 只认最近的带 overflow 的祖先, 宿主的 HeroUI Card (overflow: hidden) 与
//    CardBody (overflow-y: auto) 都不滚动, 面板于是停在编辑器末尾: 文档一长, 打开搜索时它在
//    视口之外, 在搜索框里打字还会把页面拽到底部

// 盖在视口顶边的 fixed / sticky 元素算不算顶栏: 贴着顶边、底边在视口上半部分 (整屏的遮罩,
// 例如弹窗的背板, 不算)。算就返回它盖到的位置
export const kunTopBarCover = (
  rect: { top: number; bottom: number },
  viewportHeight: number
): number | null =>
  rect.top <= 0 && rect.bottom > 0 && rect.bottom < viewportHeight / 2
    ? rect.bottom
    : null

// 底边超出视口多少就往上移多少, 但不移到编辑器顶边之上 (sticky 也不会离开它的容器)。
// 参数都是视口坐标, box 是不计本插件位移时的位置
export const kunPinBottomShift = (
  box: { top: number; bottom: number },
  containerTop: number,
  viewportBottom: number
): number =>
  Math.max(0, Math.min(box.bottom - viewportBottom, box.top - containerTop))

// 不写死顶栏的高度: 每次取视口顶边、编辑器水平中线上最上层的元素, 它属于哪个 fixed / sticky
// 的祖先, 就是被谁盖住。命中编辑器自己或它的祖先 (编辑器在弹窗里) 时没有遮挡
const topBarMargin = EditorView.coveredMargins.of((view) => {
  const doc = view.dom.ownerDocument
  const win = doc.defaultView ?? window
  const rect = view.scrollDOM.getBoundingClientRect()
  const x = Math.min(
    Math.max((rect.left + rect.right) / 2, 0),
    win.innerWidth - 1
  )
  const hit = doc.elementFromPoint(x, 0)
  if (!hit || view.dom.contains(hit) || hit.contains(view.dom)) {
    return null
  }
  for (
    let el: Element | null = hit;
    el && el !== doc.body;
    el = el.parentElement
  ) {
    if (/^(fixed|sticky)$/.test(win.getComputedStyle(el).position)) {
      const top = kunTopBarCover(el.getBoundingClientRect(), win.innerHeight)
      return top === null || el.contains(view.dom) ? null : { top, elt: el }
    }
  }
  return null
})

// 浏览器的 sticky 照旧生效 (祖先真在滚动时它已经贴好了), 读到的位置若仍超出视口底边, 再用
// transform 往上补。面板留在原位占着空间, 不改变编辑器的高度; 被移上去的面板顶边由
// CodeMirror 自己报成底边的遮挡 (panels 的 coveredMargins 读的是含 transform 的位置)
type PinMeasure = { panels: HTMLElement; shift: number } | null

const pinBottomPanels = ViewPlugin.fromClass(
  class {
    shift = 0
    readonly measure = {
      key: this,
      read: (view: EditorView): PinMeasure => {
        const panels = view.dom.querySelector<HTMLElement>(
          ':scope > .cm-panels-bottom'
        )
        if (!panels) {
          return null
        }
        const rect = panels.getBoundingClientRect()
        const box = {
          top: rect.top + this.shift,
          bottom: rect.bottom + this.shift
        }
        const viewportBottom =
          this.win.visualViewport?.height ?? this.win.innerHeight
        return {
          panels,
          shift: kunPinBottomShift(
            box,
            view.dom.getBoundingClientRect().top,
            viewportBottom
          )
        }
      },
      write: (measured: PinMeasure) => {
        this.shift = measured?.shift ?? 0
        if (measured) {
          measured.panels.style.transform = measured.shift
            ? `translateY(${-measured.shift}px)`
            : ''
        }
      }
    }

    // 视口变高变矮也要重算: CodeMirror 自己的 resize 处理只发一次不带请求的 measure, 它渲染的
    // 行范围没变时 measure 什么也不更新, 插件拿不到 update, 面板就停在旧的位移上 (实测改视口
    // 高度 150px, 面板差出 150px, 直到下一次滚动)。visualViewport 单独听: iOS 弹出键盘、双指
    // 缩放只改它, 不触发 window 的 resize
    readonly onResize = () => this.view.requestMeasure(this.measure)
    readonly win: Window

    constructor(readonly view: EditorView) {
      this.win = view.dom.ownerDocument.defaultView ?? window
      this.win.addEventListener('resize', this.onResize)
      this.win.visualViewport?.addEventListener('resize', this.onResize)
    }

    update() {
      this.view.requestMeasure(this.measure)
    }

    destroy() {
      this.win.removeEventListener('resize', this.onResize)
      this.win.visualViewport?.removeEventListener('resize', this.onResize)
    }
  },
  {
    eventObservers: {
      // 页面滚动不产生视图更新, 由 CodeMirror 转来的 scroll 事件重算
      scroll() {
        this.view.requestMeasure(this.measure)
      }
    }
  }
)

export const kunCMPageViewport = (): Extension => [
  topBarMargin,
  pinBottomPanels
]
