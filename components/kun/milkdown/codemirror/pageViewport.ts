import { EditorView } from '@codemirror/view'
import type { Extension } from '@codemirror/state'

// 代码编辑器自己不滚动 (theme.ts 让 .cm-scroller 的 overflow 为 visible), 滚动的是页面。
// CodeMirror 把光标、搜索结果滚进视口时, 只避开它自己知道的遮挡 (面板、gutter); 页面顶上
// sticky 的顶栏它不知道, 往上跳的结果会停在顶栏下面。这里经 coveredMargins 把顶栏报给它。
// 搜索面板 (.cm-panels-bottom) 靠 CodeMirror 自带的 position: sticky 贴住视口底边, 前提是
// 宿主卡片不是滚动容器 (见 components/edit/create/CreatePatch.tsx 与
// components/edit/rewrite/RewritePatch.tsx 里卡片上的注释)

// 盖在视口顶边的 fixed / sticky 元素算不算顶栏: 贴着顶边、底边在视口上半部分 (整屏的遮罩,
// 例如弹窗的背板, 不算)。算就返回它盖到的位置
export const kunTopBarCover = (
  rect: { top: number; bottom: number },
  viewportHeight: number
): number | null =>
  rect.top <= 0 && rect.bottom > 0 && rect.bottom < viewportHeight / 2
    ? rect.bottom
    : null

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

export const kunCMPageViewport = (): Extension => [topBarMargin]
