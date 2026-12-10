import { useEffectEvent, useLayoutEffect, useState } from 'react'
import type { CSSProperties, RefObject } from 'react'

// Textarea 随内容增高 (v2 用 react-textarea-autosize 8.5.9, 下称 RTA)。支持 field-sizing: content 的
// 浏览器交给 CSS; 不支持的 (Safari 26.2、Firefox 152 之前) 照 RTA 的算法量出高度写成内联样式。
// 两条路的结果相同: 高度夹在 minRows 行与 maxRows 行之间, 空框按 placeholder 的行数算 (RTA 量的是
// value || placeholder || 'x', field-sizing 也按 placeholder 定空框的大小)。
// 内联的 min-height / max-height (lh 单位) 两条路都写: SSR 出来的 HTML 在脚本运行之前就是夹好的高度。
// field-sizing 这条路的高度不经内联 px, 表里的 transition-height 没有可插值的起点, 增高没有 v2 那 100ms
// 的过渡

// RTA 的 calculateNodeHeight 夹取那一步。border-box 下 chrome 是上下内边距加边框
export const kunTextareaHeight = ({
  contentHeight,
  rowHeight,
  minRows,
  maxRows,
  chrome
}: {
  contentHeight: number
  rowHeight: number
  minRows: number
  maxRows: number
  chrome: number
}) =>
  Math.min(
    rowHeight * maxRows + chrome,
    Math.max(rowHeight * minRows + chrome, contentHeight)
  )

// v2 textarea.tsx 的 handleHeightChange: 只有 maxRows > minRows 时才更新「到顶了」, 到顶之前藏起滚动条。
// v2 拿高度与 maxRows 行直接比 (>=), 这里放宽半行: field-sizing 这条路读的 offsetHeight 是整数, 行高
// 却可以是小数 (根字号 17px 时 text-sm 的行高 21.25px, 5 行的框 106.25px 读出 106), 原样比会在已经
// 溢出时仍判「没到顶」, 滚动条被藏起来。不到顶时高度至多 maxRows - 1 行, 到顶是 maxRows 行, 半行正好
// 把两者分开, 两边各自的取整都落不过界。前提是文字框自身没有上下内边距与边框 (v2 表与 preflight 都
// 是 0): 高度里不随行数变的部分要是达到半行, 这个判据就不成立
export const kunTextareaLimitReached = (
  height: number,
  rowHeight: number,
  minRows: number,
  maxRows: number,
  previous: boolean
) => (maxRows > minRows ? height > (maxRows - 0.5) * rowHeight : previous)

// RTA 复制到量高用的隐藏 textarea 上的计算样式
const SIZING_STYLE = [
  'borderBottomWidth',
  'borderLeftWidth',
  'borderRightWidth',
  'borderTopWidth',
  'boxSizing',
  'fontFamily',
  'fontSize',
  'fontStyle',
  'fontWeight',
  'letterSpacing',
  'lineHeight',
  'paddingBottom',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'tabSize',
  'textIndent',
  'textRendering',
  'textTransform',
  'width',
  'wordBreak',
  'wordSpacing',
  'scrollbarGutter'
] as const

const HIDDEN_STYLE: Record<string, string> = {
  'min-height': '0',
  'max-height': 'none',
  height: '0',
  visibility: 'hidden',
  overflow: 'hidden',
  position: 'absolute',
  'z-index': '-1000',
  top: '0',
  right: '0',
  display: 'block'
}

let hiddenTextarea: HTMLTextAreaElement | null = null

// RTA 的量法: 在一个复制了排版样式的隐藏 textarea 里放同样的文字读 scrollHeight, 不动真的那个
// (把真框先压成 0 再量会让页面高度瞬间变小, 贴底时滚动位置会跳)
const measureRta = (element: HTMLTextAreaElement) => {
  const style = getComputedStyle(element)
  if (!style.boxSizing) {
    return null
  }
  if (!hiddenTextarea) {
    hiddenTextarea = document.createElement('textarea')
    hiddenTextarea.setAttribute('tabindex', '-1')
    hiddenTextarea.setAttribute('aria-hidden', 'true')
  }
  if (!hiddenTextarea.parentNode) {
    document.body.appendChild(hiddenTextarea)
  }
  for (const key of SIZING_STYLE) {
    hiddenTextarea.style[key] = style[key]
  }
  for (const [key, value] of Object.entries(HIDDEN_STYLE)) {
    hiddenTextarea.style.setProperty(key, value, 'important')
  }
  const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
  const border =
    parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)
  const isBorderBox = style.boxSizing === 'border-box'
  hiddenTextarea.value = element.value || element.placeholder || 'x'
  const contentHeight =
    hiddenTextarea.scrollHeight + (isBorderBox ? border : -padding)
  hiddenTextarea.value = 'x'
  const rowHeight = hiddenTextarea.scrollHeight - padding
  return {
    contentHeight,
    rowHeight,
    chrome: isBorderBox ? padding + border : 0
  }
}

let fieldSizingSupport: boolean | undefined

const supportsFieldSizing = () => {
  fieldSizingSupport ??=
    typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content')
  return fieldSizingSupport
}

export const useKunTextareaAutosize = (
  domRef: RefObject<HTMLTextAreaElement | null>,
  minRows: number,
  maxRows: number
) => {
  const [isLimitReached, setLimitReached] = useState(false)

  const resize = () => {
    const element = domRef.current
    if (!element) {
      return
    }
    let height: number
    let rowHeight: number
    if (supportsFieldSizing()) {
      height = element.offsetHeight
      rowHeight = parseFloat(getComputedStyle(element).lineHeight)
    } else {
      const sizing = measureRta(element)
      if (!sizing) {
        return
      }
      rowHeight = sizing.rowHeight
      height = kunTextareaHeight({ ...sizing, minRows, maxRows })
      const next = `${height}px`
      if (element.style.height !== next) {
        // 与 RTA 一样带 important
        element.style.setProperty('height', next, 'important')
      }
    }
    setLimitReached((previous) =>
      kunTextareaLimitReached(height, rowHeight, minRows, maxRows, previous)
    )
  }

  // RTA 每次渲染之后量一次。值在 DOM 里的 (register()) 被改写时, textField.tsx 的同步让这里重渲染
  useLayoutEffect(resize)

  // 宽度变了 (窗口尺寸) 或字体加载完, 折行会变 (RTA 同样监听这两个)
  const onLayoutChange = useEffectEvent(resize)
  useLayoutEffect(() => {
    const listener = () => onLayoutChange()
    window.addEventListener('resize', listener)
    document.fonts?.addEventListener('loadingdone', listener)
    return () => {
      window.removeEventListener('resize', listener)
      document.fonts?.removeEventListener('loadingdone', listener)
    }
  }, [])

  const style = {
    fieldSizing: 'content',
    minHeight: `${minRows}lh`,
    maxHeight: `${maxRows}lh`
  } as CSSProperties

  return {
    style,
    hideScroll: isLimitReached ? undefined : ('true' as const)
  }
}
