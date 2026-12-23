import {
  Editor,
  editorStateCtx,
  editorViewCtx,
  parserCtx,
  serializerCtx
} from '@milkdown/core'
import { automd } from '@milkdown/plugin-automd'
import { commonmark } from '@milkdown/preset-commonmark'
import { gfm } from '@milkdown/preset-gfm'
import { customInputRulesKey } from '@milkdown/prose'
import { EditorState, TextSelection } from '@milkdown/prose/state'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { configureKunInlineSync } from '../plugins/components/inlineSync'
import { configureKunWriteBack } from '../plugins/components/writeBack'
import type { Ctx } from '@milkdown/ctx'
import type { Node } from '@milkdown/prose/model'
import type { Plugin, Transaction } from '@milkdown/prose/state'
import type { EditorView } from '@milkdown/prose/view'

// 在可视化编辑器里逐字打 `**粗体**`: 先问输入规则, 没有规则接手才把字写进去, 每个字之后让
// automd 的那一帧跑完。两者各自都对, 出错的是先后 (见 inlineSync.ts), 所以这里两样都装上;
// 视图是顶替的, 「下一帧」由 flushFrames 代跑

let ctx: Ctx
let editor: Editor
let plugins: readonly Plugin[]
let inputRules: Plugin
let parse: (markdown: string) => Node
let serialize: (doc: Node) => string
let dispatched = 0
const frames: (() => void)[] = []

const GLOBAL_STUBS = [
  'document',
  'addEventListener',
  'removeEventListener',
  'dispatchEvent',
  'requestAnimationFrame',
  'cancelAnimationFrame'
] as const

beforeAll(async () => {
  const bus = new EventTarget()
  Object.assign(globalThis, {
    document: { body: {} },
    addEventListener: bus.addEventListener.bind(bus),
    removeEventListener: bus.removeEventListener.bind(bus),
    dispatchEvent: bus.dispatchEvent.bind(bus),
    requestAnimationFrame: (run: () => void) => frames.push(run),
    cancelAnimationFrame: (id: number) => {
      frames[id - 1] = () => {}
    }
  })

  editor = await Editor.make()
    .enableView(false)
    .config(configureKunWriteBack)
    .config(configureKunInlineSync)
    .use(commonmark)
    .use(gfm)
    .use(automd)
    .create()

  ctx = editor.ctx
  const state = ctx.get(editorStateCtx)
  const rules = customInputRulesKey.get(state)
  if (!rules) {
    throw new Error('customInputRules 插件没有注册')
  }
  inputRules = rules
  plugins = state.plugins
  parse = ctx.get(parserCtx) as unknown as typeof parse
  serialize = ctx.get(serializerCtx) as unknown as typeof serialize
})

afterAll(async () => {
  await editor?.destroy()
  for (const name of GLOBAL_STUBS) {
    Reflect.deleteProperty(globalThis, name)
  }
})

const flushFrames = () => {
  while (frames.length) {
    frames.splice(0).forEach((run) => run())
  }
}

// 打开 markdown, 把光标放到第一段里 before 这段文字之后, 逐字输入 typed; 返回写回的 markdown
const typeAfter = (markdown: string, before: string, typed: string) => {
  const view = {
    composing: false,
    editable: true,
    hasFocus: () => true,
    state: EditorState.create({ doc: parse(markdown), plugins: [...plugins] }),
    dispatch: (tr: Transaction) => {
      dispatched++
      view.state = view.state.apply(tr)
    }
  }
  if (ctx.isInjected(editorViewCtx)) {
    ctx.set(editorViewCtx, view as never)
  } else {
    ctx.inject(editorViewCtx, view as never)
  }

  const offset = view.state.doc.firstChild?.textContent.indexOf(before) ?? -1
  expect(offset).toBeGreaterThanOrEqual(0)
  view.dispatch(
    view.state.tr.setSelection(
      TextSelection.create(view.state.doc, 1 + offset + before.length)
    )
  )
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
    flushFrames()
  }
  return serialize(view.state.doc)
}

const type = (typed: string) => typeAfter('', '', typed)

describe('逐字输入的加粗', () => {
  it.each([
    ['行首', '**重点** 完'],
    ['空格之后', '剧情 **重点** 完'],
    ['中文标点之后', '剧情，**重点** 完'],
    ['括号里', '(__重点__)'],
    ['字之间', '剧情**重点**完'],
    ['拉丁字母', 'text **bold** after'],
    ['标题里', '# **重点** 完'],
    ['列表里', '1. **重点** 完'],
    // 下面两种加粗的输入规则不接手, 靠 automd 在打完第二个标记之后重读
    ['半角冒号之后', '注意:**重点** 完'],
    ['文字里有下划线', '**foo_bar** 完'],
    ['前面还有别的下划线', 'a__b 与 __重点__ 完'],
    ['套着斜体', '**重点 *斜体* 重点** 完'],
    ['以斜体结尾', '**重点 *斜体*** 完'],
    ['加粗斜体', '***重点*** 完'],
    ['加粗斜体, 下划线', '___重点___ 完']
  ])('%s: %s', (_name, typed) => {
    expect(type(typed)).toBe(`${typed}\n`)
  })

  // 改之前这一步先闪成斜体
  it.each(['**重点*', '__重点_'])('打到 %s 时还是原样的文字', (typed) => {
    expect(parse(type(typed)).firstChild?.toString()).toBe(
      `paragraph("${typed}")`
    )
  })

  it('给已有的文字补上两头的标记', () => {
    expect(typeAfter('剧情 \\*\\*重点，完', '重点', '**')).toBe(
      '剧情 **重点**，完\n'
    )
  })
})

// 跳过的只有「加粗打了一半」这一次重读
describe('别的转换照旧', () => {
  it.each([
    ['斜体', '剧情 *重点* 完', '剧情 *重点* 完\n'],
    ['斜体, 下划线', '剧情 _重点_ 完', '剧情 _重点_ 完\n'],
    ['没有打完加粗, 接着往下写', '**重点* 完', '\\**重点* 完\n'],
    // 末尾长得像打了一半的加粗, 其实已经是完整的标记
    ['斜体里有两个星号', '*2**3*', '*2\\*\\*3*\n'],
    ['加粗里有一个星号', '**a*b**', '**a\\*b**\n']
  ])('%s: %s', (_name, typed, expected) => {
    expect(type(typed)).toBe(expected)
  })

  it('在已有的星号前面补一个, 加粗当场成立', () => {
    expect(typeAfter('\\*\\*重点\\*', '重点', '*')).toBe('**重点**\n')
  })

  // automd 原来的条件还在: 重读出来没有变化就不替换, 否则每打一个字都多一次事务
  it('没有标记的字, 只有输入本身的事务', () => {
    dispatched = 0
    type('重点')
    // 一次放光标, 两次输入
    expect(dispatched).toBe(3)
  })

  // 跳不跳过只看光标这一处
  it('同一段里别处有落单的星号加斜体', () => {
    expect(typeAfter('前 \\**甲* 后', '前', ' **foo_bar**')).toBe(
      '前 **foo_bar** \\**甲* 后\n'
    )
  })
})
