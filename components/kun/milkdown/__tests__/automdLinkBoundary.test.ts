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
import { EditorState, TextSelection } from '@milkdown/prose/state'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { configureKunWriteBack } from '../plugins/components/writeBack'
import type { Ctx } from '@milkdown/ctx'
import type { Node } from '@milkdown/prose/model'
import type { Plugin, Transaction } from '@milkdown/prose/state'

// automd 在编辑器有焦点时, 每个改了文档的事务之后都把光标所在那一块按 markdown 重读一遍再
// 换回去 (下一帧)。@milkdown/plugin-automd 7.23 重读时会把「链接 + 紧跟着的普通文字」并成
// 一个链接 (为了让邮箱自动链接跟着输入变长, 却没有限定在邮箱上): 在含链接的段落里改一个字,
// 链接后面的文字就进了链接, 写回表单、发布出去的内容随之改变。
// 上游在 7.28.0 修掉了 (milkdown#2802): 只把邮箱自动链接后面的文字并回链接。之前本站用
// pnpm 的依赖补丁把合并限定在 mailto 链接上, 升级后补丁已删。
//
// 这里用编辑器真实的 schema、解析器、序列化器与 automd 插件，以 enableView(false) 启动
// 无视图实例；automd 只向视图要 hasFocus / editable / state / dispatch，给它一个顶替的
// 即可，「下一帧」由下面的 flushFrames 代跑。升级 milkdown 之后先看这里红不红

let editor: Editor
let ctx: Ctx
let plugins: readonly Plugin[]
let parse: (markdown: string) => Node
let serialize: (doc: Node) => string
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
    .use(commonmark)
    .use(gfm)
    .use(automd)
    .create()

  ctx = editor.ctx
  plugins = ctx.get(editorStateCtx).plugins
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

// 打开 markdown, 把插入点放到第一段里 before 这段文字之后, 逐字输入 typed, 每个字之后让
// automd 的那一帧跑完; 返回写回的 markdown
const typeAfter = (markdown: string, before: string, typed: string) => {
  const view = {
    state: EditorState.create({ doc: parse(markdown), plugins: [...plugins] }),
    editable: true,
    hasFocus: () => true,
    dispatch: (tr: Transaction) => {
      view.state = view.state.apply(tr)
    }
  }
  if (ctx.isInjected(editorViewCtx)) {
    ctx.set(editorViewCtx, view as never)
  } else {
    ctx.inject(editorViewCtx, view as never)
  }

  const paragraph = view.state.doc.firstChild as Node
  const offset = paragraph.textContent.indexOf(before)
  expect(offset).toBeGreaterThanOrEqual(0)
  view.dispatch(
    view.state.tr.setSelection(
      TextSelection.create(view.state.doc, 1 + offset + before.length)
    )
  )
  for (const char of typed) {
    view.dispatch(view.state.tr.insertText(char))
    flushFrames()
  }
  return serialize(view.state.doc)
}

describe('automd 重读含链接的段落', () => {
  it.each([
    ['段末', '后面文字', '见[官网](https://a.example)后面文字x\n'],
    ['链接后的文字中间', '后面', '见[官网](https://a.example)后面x文字\n'],
    ['链接之前', '见', '见x[官网](https://a.example)后面文字\n']
  ])('在%s输入: 链接后面的文字不进链接', (_name, before, expected) => {
    expect(typeAfter('见[官网](https://a.example)后面文字', before, 'x')).toBe(
      expected
    )
  })

  it('拉丁字母的链接文字也一样', () => {
    expect(typeAfter('see [site](https://a.example) more', ' more', '!')).toBe(
      'see [site](https://a.example) more!\n'
    )
  })

  it('两个链接之间的文字留在链接外', () => {
    expect(
      typeAfter(
        '[甲](https://a.example)与[乙](https://b.example)都行',
        '都行',
        'x'
      )
    ).toBe('[甲](https://a.example)与[乙](https://b.example)都行x\n')
  })

  // 最常见的触发方式: 手打一个链接, 接着往下写
  it('手打链接语法之后接着输入的字留在链接外', () => {
    expect(typeAfter('x', 'x', ' [官网](https://a.example)后面')).toBe(
      'x [官网](https://a.example)后面\n'
    )
  })

  // 并进链接的那段文字只留下链接一个 mark: 强调与行内代码原来会一起丢掉
  it.each([
    '[官网](https://a.example)*斜*后面',
    '[官网](https://a.example)`码`后面'
  ])('%s: 链接后面带格式的文字保持原样', (markdown) => {
    expect(typeAfter(markdown, '后面', 'x')).toBe(`${markdown}x\n`)
  })
})

// 上游的修法是收窄不是删除: 合并「链接 + 后续文字」是为了让邮箱地址后面落在链接外的字并回
// 地址里再整个重判, 这一条对 mailto 链接照旧 (第一条: 整段不合并的话结果是 <a@b.co>m)。
// 其余几条眼下不靠合并也成立 (链接的 mark 是 inclusive 的, 接着打的字本来就在链接里),
// 留着是为了升级: 上游 7.24.0 把链接改成了 inclusive: false, 那之后它们全靠这次合并
describe('邮箱与网址的自动链接照旧', () => {
  it.each([
    [
      '邮箱后面紧跟的字并回地址',
      '<a@b.co>m 后面',
      '后面',
      'x',
      '<a@b.com> 后面x\n'
    ],
    ['逐字打出邮箱', 'x', 'x', ' a@b.com', 'x <a@b.com>\n'],
    ['邮箱后面接着写', 'x', 'x', ' a@b.com 你好', 'x <a@b.com> 你好\n'],
    ['邮箱后面是标点', 'x', 'x', ' a@b.com, ok', 'x <a@b.com>, ok\n'],
    ['给已有的邮箱补一个字', '<a@b.co>', 'a@b.co', 'm', '<a@b.com>\n'],
    [
      '逐字打出网址',
      'x',
      'x',
      ' https://a.example/p',
      'x <https://a.example/p>\n'
    ]
  ])('%s', (_name, markdown, before, typed, expected) => {
    expect(typeAfter(markdown, before, typed)).toBe(expected)
  })
})

// 重读的那一份是先写成 markdown 再读回来的: 写出的标记读不回来, 在加粗过的段落里接着打
// 一个字, 编辑器里的加粗当场就变成字面星号。写法的由来见 markdownRoundTrip.test.ts
describe('automd 重读带中文标点的标记', () => {
  it.each([
    ['加粗', '**注意：**&#x5148;看说明'],
    ['斜体', '*注意：*&#x5148;看说明'],
    ['删除线', '~~注意：~~&#x5148;看说明']
  ])('%s的后面接着打字, 标记还在', (_name, markdown) => {
    expect(typeAfter(markdown, '说明', '。')).toBe(`${markdown}。\n`)
  })
})
