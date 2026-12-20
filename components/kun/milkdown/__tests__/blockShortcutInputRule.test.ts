import {
  Editor,
  editorStateCtx,
  parserCtx,
  serializerCtx
} from '@milkdown/core'
import { commonmark } from '@milkdown/preset-commonmark'
import { gfm } from '@milkdown/preset-gfm'
import { customInputRulesKey } from '@milkdown/prose'
import { EditorState, TextSelection } from '@milkdown/prose/state'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { configureKunWriteBack } from '../plugins/components/writeBack'
import { kunDirectives } from '../plugins/components/kunDirectives'
import {
  kunLinkInputRule,
  kunLinkNode
} from '../plugins/components/link/linkPlugin'
import {
  videoInputRule,
  videoNode
} from '../plugins/components/video/videoPlugin'
import type { Node } from '@milkdown/prose/model'
import type { Plugin, Transaction } from '@milkdown/prose/state'
import type { EditorView } from '@milkdown/prose/view'

// 「编辑预览」里的两个快捷写法: 打完 `[[文字]](地址)` / `{{kun-video="地址"}}` 的最后一个
// 字, 这一串换成一个链接卡片 / 视频块。规则为什么要锚定光标、替换起点为什么就是 start, 见
// videoPlugin.tsx 的 videoInputRule。这里用编辑器真实的 schema、序列化器与 milkdown core 的
// 规则运行器 (customInputRules), 视图拿一个顶替的 (运行器只向它要 composing / state / dispatch);
// 升级 milkdown 之后这里变红, 先查运行器交给 handler 的 start 与 inCodeMark 的语义变了没有

let editor: Editor
let inputRules: Plugin
let parse: (markdown: string) => Node
let serialize: (doc: Node) => string

const GLOBAL_STUBS = [
  'document',
  'addEventListener',
  'removeEventListener',
  'dispatchEvent'
] as const

beforeAll(async () => {
  const bus = new EventTarget()
  Object.assign(globalThis, {
    document: { body: {} },
    addEventListener: bus.addEventListener.bind(bus),
    removeEventListener: bus.removeEventListener.bind(bus),
    dispatchEvent: bus.dispatchEvent.bind(bus)
  })

  editor = await Editor.make()
    .enableView(false)
    .config(configureKunWriteBack)
    .use(commonmark)
    .use(gfm)
    .use([kunDirectives].flat())
    .use([videoNode, videoInputRule, kunLinkNode, kunLinkInputRule].flat())
    .create()

  const state = editor.ctx.get(editorStateCtx)
  const plugin = customInputRulesKey.get(state)
  if (!plugin) {
    throw new Error('customInputRules 插件没有注册')
  }
  inputRules = plugin
  parse = editor.ctx.get(parserCtx) as unknown as typeof parse
  serialize = editor.ctx.get(serializerCtx) as unknown as typeof serialize
})

afterAll(async () => {
  await editor?.destroy()
  for (const name of GLOBAL_STUBS) {
    Reflect.deleteProperty(globalThis, name)
  }
})

interface FakeView {
  composing: boolean
  state: EditorState
  dispatch: (tr: Transaction) => void
}

// 打开 markdown, 把光标放到第一个含有 before 的文本块里 before 之后 (before 为空串即第一个
// 文本块的开头)。用例里的文本块不含图片、硬换行这类行内叶子, 文字下标与位置一一对应
const openAt = (markdown: string, before: string): FakeView => {
  const view: FakeView = {
    composing: false,
    state: EditorState.create({ doc: parse(markdown) }),
    dispatch: (tr) => {
      view.state = view.state.apply(tr)
    }
  }

  let cursor: number | null = null
  view.state.doc.descendants((node, pos) => {
    if (cursor !== null) return false
    if (!node.isTextblock) return true
    const index = node.textContent.indexOf(before)
    if (index >= 0) cursor = pos + 1 + index + before.length
    return false
  })
  if (cursor === null) {
    throw new Error(`文档里没有「${before}」`)
  }
  view.dispatch(
    view.state.tr.setSelection(TextSelection.create(view.state.doc, cursor))
  )
  return view
}

// 浏览器里逐字输入时的路径: 先问输入规则, 没有规则接手才把字写进去
const typeChars = (view: FakeView, typed: string) => {
  for (const char of typed) {
    const { from, to } = view.state.selection
    const insert = () => view.state.tr.insertText(char, from, to)
    const handled = inputRules.props.handleTextInput?.call(
      inputRules,
      view as unknown as EditorView,
      from,
      to,
      char,
      insert
    )
    if (!handled) {
      view.dispatch(insert())
    }
  }
}

// 回车: 只看输入规则接不接手 (不接手时浏览器里才轮到 splitBlock)
const pressEnter = (view: FakeView) =>
  inputRules.props.handleKeyDown?.call(
    inputRules,
    view as unknown as EditorView,
    { key: 'Enter' } as KeyboardEvent
  ) === true

const typeAfter = (markdown: string, before: string, typed: string) => {
  const view = openAt(markdown, before)
  typeChars(view, typed)
  return serialize(view.state.doc)
}

const LINK = '[[官网]](https://a.example)'
const LINK_BLOCK = '::kun-link{href="https://a.example" text="官网"}'
const VIDEO = '{{kun-video="https://a.example/v.mp4"}}'
const VIDEO_BLOCK = '::kun-video{src="https://a.example/v.mp4"}'

describe('快捷写法打完时换成块', () => {
  it.each([
    ['链接', LINK, LINK_BLOCK],
    ['视频', VIDEO, VIDEO_BLOCK]
  ])('%s: 在空段落里打出, 整段换成块、不留空段', (_name, typed, block) => {
    expect(typeAfter('', '', typed)).toBe(`${block}\n`)
  })

  it.each([
    ['链接', LINK, LINK_BLOCK],
    ['视频', VIDEO, VIDEO_BLOCK]
  ])('%s: 在段尾打出, 前文一个字不少', (_name, typed, block) => {
    expect(typeAfter('看这里', '看这里', typed)).toBe(`看这里\n\n${block}\n`)
  })

  it.each([
    ['链接', LINK, LINK_BLOCK],
    ['视频', VIDEO, VIDEO_BLOCK]
  ])('%s: 在段中打出, 拆成前后两段', (_name, typed, block) => {
    expect(typeAfter('看这里后面', '看这里', typed)).toBe(
      `看这里\n\n${block}\n\n后面\n`
    )
  })

  it('上一段的文字不受影响', () => {
    expect(typeAfter('第一段\n\n第二段', '第二段', LINK)).toBe(
      `第一段\n\n第二段\n\n${LINK_BLOCK}\n`
    )
  })
})

// 段里已经有字面的触发串时, 之后的按键与回车不碰它
describe('字面的触发串留在原处', () => {
  const literals = [
    ['行内代码里的链接写法', '写法 `[[说明]](https://a.example)` 之后继续输入'],
    [
      '行内代码里的视频写法',
      '写法 `{{kun-video="https://a.example/v.mp4"}}` 之后继续输入'
    ],
    ['转义过的链接写法', '写法 \\[\\[说明]](https://a.example) 之后继续输入'],
    [
      '普通文字里的视频写法',
      '写法 {{kun-video="https://a.example/v.mp4"}} 之后继续输入'
    ]
  ] as const

  // 对照的是打开之后原样序列化的结果 (裸网址会被写成 <…>), 不是原文
  it.each(literals)('%s: 在段尾打字', (_name, markdown) => {
    const view = openAt(markdown, '之后继续输入')
    const before = serialize(view.state.doc)
    typeChars(view, '。')
    expect(serialize(view.state.doc)).toBe(before.replace(/\n$/, '。\n'))
  })

  it.each(literals)('%s: 在段尾按回车', (_name, markdown) => {
    const view = openAt(markdown, '之后继续输入')
    const before = serialize(view.state.doc)
    expect(pressEnter(view)).toBe(false)
    expect(serialize(view.state.doc)).toBe(before)
  })

  it.each([
    ['链接', '写法 `[[说明]](https://a.example` 后', 'a.example', ')'],
    ['视频', '写法 `{{kun-video="https://a.example/v.mp4"}` 后', 'v.mp4"}', '}']
  ])(
    '%s: 在行内代码里补上最后一个字, 仍是代码',
    (_name, markdown, before, typed) => {
      const view = openAt(markdown, before)
      typeChars(view, typed)
      expect(view.state.doc.childCount).toBe(1)
      expect(view.state.doc.firstChild?.textContent).toBe(
        markdown.replaceAll('`', '').replace(before, `${before}${typed}`)
      )
    }
  )

  it('段末只有快捷写法时按回车不再转换 (收窄: 要转换就打它的最后一个字)', () => {
    const markdown = '\\[\\[官网]](https://a.example)'
    const view = openAt(markdown, '(https://a.example)')
    const before = serialize(view.state.doc)
    expect(pressEnter(view)).toBe(false)
    expect(serialize(view.state.doc)).toBe(before)
  })
})
