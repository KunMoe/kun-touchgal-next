import { Editor, parserCtx, schemaCtx, serializerCtx } from '@milkdown/core'
import { commonmark } from '@milkdown/preset-commonmark'
import { gfm } from '@milkdown/preset-gfm'
import { Transform } from '@milkdown/prose/transform'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { kunMarkdownCorpus } from '~/server/render/__tests__/fixtures/markdownCorpus'
import { renderKunMarkdown } from '~/server/render/renderKunMarkdown'
import { classifyKunRoundTrip } from '~/utils/markdown/roundTrip'
import { configureKunWriteBack } from '../plugins/components/writeBack'
import { kunDirectives } from '../plugins/components/kunDirectives'
import { kunLinkNode } from '../plugins/components/link/linkPlugin'
import { videoNode } from '../plugins/components/video/videoPlugin'
import type { Node } from '@milkdown/prose/model'

// 可视化编辑器的 markdown 往返: 用编辑器真实的解析器、序列化器与节点定义, 把 markdown
// 读成文档再写回 markdown。不需要浏览器 —— 这两步不碰视图, 以 enableView(false) 启动
// 无视图实例, 只有 milkdown 的就绪信号借用了全局的事件方法, 下面给它一条事件总线即可。
//
// 守的是简介编辑的三件事: 任何内容都能打开 (P24-01), 写回的 markdown 不改变发布结果
// (P24-02), 再次打开、保存得到同样的 markdown

type Parser = (markdown: string) => Node
type Serializer = (doc: Node) => string

let editor: Editor
let parse: Parser
let serialize: Serializer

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
    .use([videoNode, kunLinkNode].flat())
    .create()

  parse = editor.ctx.get(parserCtx) as unknown as Parser
  serialize = editor.ctx.get(serializerCtx) as unknown as Serializer
})

afterAll(async () => {
  await editor?.destroy()
  for (const name of GLOBAL_STUBS) {
    Reflect.deleteProperty(globalThis, name)
  }
})

const roundTrip = (markdown: string) => serialize(parse(markdown))

const nodesOf = (markdown: string) => {
  const nodes: { name: string; attrs: unknown }[] = []
  parse(markdown).descendants((node) => {
    nodes.push({ name: node.type.name, attrs: node.attrs })
  })
  return nodes
}

const publish = async (markdown: string) =>
  (await renderKunMarkdown('introduction', markdown, { cache: false })).html

describe('普通文字里的冒号', () => {
  it.each([
    '发售时间 10:30 开始',
    '注:这个补丁很好',
    'Re:Zero 是一部作品',
    '主角 CV:花澤香菜',
    '比例 16:9 屏幕',
    'CV:花澤香菜 **粗体**',
    '比例 16:9{.wide} 屏幕'
  ])('%s 写回时不加反斜杠', (markdown) => {
    expect(roundTrip(markdown)).toBe(`${markdown}\n`)
  })

  // 旧版编辑器给冒号加过转义: 再保存一次就去掉, 显示不变
  it('存量里的 \\: 读成冒号, 写回时不再转义', () => {
    expect(roundTrip('时间 10\\:30 开始')).toBe('时间 10:30 开始\n')
    expect(roundTrip('Re\\:Zero **粗体**')).toBe('Re:Zero **粗体**\n')
  })

  it('链接地址里的冒号不被转义', () => {
    expect(roundTrip('[官网](https://a.example/x:y)')).toBe(
      '[官网](https://a.example/x:y)\n'
    )
    expect(roundTrip('见 https://a.example/x:y')).not.toContain('\\:')
  })
})

describe('视频与链接短代码', () => {
  it('成为编辑器节点, 属性是校验过的值', () => {
    expect(
      nodesOf(
        '::kun-video{src="https://a.example/v.mp4"}\n\n::kun-link{href="https://a.example" text="正版"}'
      )
    ).toEqual([
      { name: 'kun-video', attrs: { src: 'https://a.example/v.mp4' } },
      { name: 'kun-link', attrs: { href: 'https://a.example', text: '正版' } }
    ])
  })

  it.each([
    '::kun-video{src="https://a.example/v.mp4"}\n',
    '::kun-link{href="https://a.example" text="正版"}\n',
    '前言\n\n::kun-video{src="https://a.example/v.mp4"}\n\n后记\n'
  ])('%s 往返不变', (markdown) => {
    expect(roundTrip(markdown)).toBe(markdown)
  })

  it('属性不合格的不成为节点, 按原文进编辑器', () => {
    expect(
      nodesOf('::kun-link{href="javascript:alert(1)" text="x"}').map(
        (node) => node.name
      )
    ).toEqual(['paragraph', 'text'])
  })
})

// 投稿模板留下的占位短代码: 发布时不显示。编辑器要把它留住 (卡片会提示无效),
// 否则打开再保存就悄悄删掉了这一行。空属性写回时省掉 ="", 含义不变
describe('地址没填的短代码', () => {
  it.each([
    [
      '## 支持正版\n\n::kun-link{href="" text="点我前往购买"}',
      '## 支持正版\n\n::kun-link{href text="点我前往购买"}\n'
    ],
    ['::kun-video{src=""}', '::kun-video{src}\n']
  ])('%s 保留成节点, 发布时始终不显示', async (markdown, written) => {
    expect(roundTrip(markdown)).toBe(written)
    expect(roundTrip(written)).toBe(written)
    expect(await publish(written)).toBe(await publish(markdown))
    expect(await publish(markdown)).not.toContain('<div')
  })
})

describe('编辑器不认识的写法', () => {
  // 认不出的节点曾让解析抛错, 编辑区一片空白
  it.each([
    ['未注册的整行指令', '::foo{bar=1}', '\\::foo{bar=1}\n'],
    ['容器写法', ':::note\n内容\n:::', '\\:::note\n内容\n\\:::\n'],
    [
      '行内写法的短代码',
      '前文 :kun-video{src="/v.mp4"} 后文',
      '前文 :kun-video{src="/v.mp4"} 后文\n'
    ]
  ])('%s按原文打开, 写回后仍是原文', (_name, markdown, written) => {
    expect(roundTrip(markdown)).toBe(written)
    expect(roundTrip(written)).toBe(written)
  })
})

// 列表项的第一块不是段落时, 编辑器会在它前面补一个空段落 (文档结构要求列表项以
// 段落开头)。这个空段落曾被写成 <br />, 发布端把它连同紧跟的下一行读成一个 HTML 块,
// 而原始 HTML 不输出 —— 保存一次, 那一块就从页面上消失了
describe('列表项的第一块不是段落', () => {
  it.each([
    ['引用', '- > 引用里的话\n- 下一项'],
    ['标题', '- ## 小标题\n- 下一项'],
    ['嵌套列表', '- - 里层\n- 下一项'],
    ['代码块', '- ```\n  code\n  ```\n- 下一项'],
    ['短代码', '- ::kun-link{href="https://a.example" text="正版"}\n- 下一项'],
    ['有序列表里的引用', '1. > 引用\n2. 下一项'],
    ['第一块之后还有内容', '- > 引用\n\n  正文\n- 下一项']
  ])('%s: 写回后发布结果不变, 再存一次也不变', async (_name, markdown) => {
    const written = roundTrip(markdown)

    expect(written).not.toContain('<br')
    expect(await publish(written)).toBe(await publish(markdown))
    expect(roundTrip(written)).toBe(written)
  })

  // 用户自己留的空行不受影响: 仍按原样保留
  it('列表项之外的空段落照旧写成占位', () => {
    expect(roundTrip('第一段\n\n<br />\n\n第二段')).toBe(
      '第一段\n\n<br />\n\n第二段\n'
    )
  })
})

// 尖括号自动链接里的字符都是字面的, 反斜杠不是转义。序列化器却照正文的规则给它
// 再加一个反斜杠: 每保存一次, 地址里的反斜杠就翻一倍, 发布出来的链接跟着变
describe('自动链接里的反斜杠', () => {
  it.each([
    'https://www.example.com/work/=/product\\_id/RJ274004.html',
    '<https://www.example.com/a\\_b>',
    '<https://www.example.com/a\\\\_b*c>'
  ])('%s 写回后地址不变, 再存一次也不变', async (markdown) => {
    const written = roundTrip(markdown)

    expect(await publish(written)).toBe(await publish(markdown))
    expect(roundTrip(written)).toBe(written)
  })
})

// 选中「注意：」点加粗, 后面紧跟着正文: 裸的 `**注意：**先看说明` 不是加粗 (结束的星号前面
// 是标点、后面是字), 编辑器里看着是加粗, 发布出来是字面星号。序列化器要把紧挨着标记的那个字
// 写成字符引用 (`**注意：**&#x5148;看说明`), 两边才都读成加粗。
// 写标记的 handler 只带一个 attention 字段, 检查由 mdast-util-to-markdown 做, 它从 2.1.3 起才认
// 这个字段; 删除线的 handler 从 mdast-util-gfm-strikethrough 2.0.1 起才带它。这里变红, 先看锁文件
// 里这两个包是不是又解析到了更老的版本 (pnpm-workspace.yaml 的 overrides)
describe.each([
  ['加粗', 'strong', 'strong'],
  ['斜体', 'emphasis', 'em'],
  ['删除线', 'strike_through', 'del']
])('给以中文标点开头或结尾的文字加%s', (_name, mark, tag) => {
  it.each([
    ['', '注意：', '先看说明'],
    ['请看', '「重点」', '这里的说明'],
    ['请看', '“重点”', '这里的说明'],
    ['本作', '（重要）', '需要补丁'],
    ['改编自', '《原作》', '的前半部'],
    ['剧情', '真棒！', '强烈推荐']
  ])('%s[%s]%s: 发布出来有格式', async (before, marked, after) => {
    const from = 1 + before.length
    const doc = new Transform(parse(before + marked + after)).addMark(
      from,
      from + marked.length,
      editor.ctx.get(schemaCtx).marks[mark].create()
    ).doc
    const written = serialize(doc)

    expect(await publish(written)).toBe(
      `<p>${before}<${tag}>${marked}</${tag}>${after}</p>`
    )
    // 再次打开还是这一份文档, 写出的 markdown 也不变 (门禁不会把它判成有损)
    expect(parse(written).toString()).toBe(doc.toString())
    expect(roundTrip(written)).toBe(written)
  })
})

// 编辑器写回后发布结果会变的语料。修好之后这里的条目要删掉
const KNOWN_DIVERGENCE = new Set([
  // 紧凑列表里, 还原出的原文行与下一行本是两段、中间却没有空行。markdown 写不出
  // 这种结构, 写回时只能补上空行, 整张列表因此变松散 (段落之间多了间距, 文字不变)
  'directive-restored-in-tight-list'
])

// 方言覆盖的语料 (冒号、指令、文首的 ---) 逐条过一遍
describe.each(
  kunMarkdownCorpus
    .filter((entry) =>
      entry.tags.some(
        (tag) => tag === 'colon' || tag === 'directive' || tag === 'frontmatter'
      )
    )
    .map((entry) => [entry.id, entry.markdown] as const)
)('语料 %s', (id, markdown) => {
  it('写回的 markdown 发布出来与原文相同', async () => {
    const same =
      (await publish(roundTrip(markdown))) === (await publish(markdown))

    expect(same).toBe(!KNOWN_DIVERGENCE.has(id))
  })

  it('再次打开、保存得到同样的 markdown', () => {
    const written = roundTrip(markdown)

    expect(roundTrip(written)).toBe(written)
  })
})

// 无损门禁 (utils/markdown/roundTrip.ts) 拿编辑器真实的输出逐条对照发布结果。
// 守的是它唯一不能犯的错: 说「发布结果不变」而实际变了。反过来 (发布结果没变却判成
// 有损) 只是多问用户一句, 允许, 但每一条都登记在下面
//
// 升级 milkdown / prosemirror / remark 一族之后这里变红: 新冒出来的「有损」先当作
// 上游序列化器的回归去查, 不要直接把它加进名单

// 脚注锚点里那段由原文算出的标识随写法变, 不算发布结果的变化
const withoutFootnoteScope = (html: string) =>
  html.replace(/(user-content-fn(?:ref)?-)[0-9a-f]{16}-/g, '$1')

// 语料里编辑器写回后被门禁判为有损的条目
const KNOWN_LOSSY = new Set([
  // 发布结果确实变了: 见上面的 KNOWN_DIVERGENCE
  'directive-restored-in-tight-list',
  // 编辑器丢掉了围栏上语言后面的那段 (`js {1-3}` 的 `{1-3}`)。发布端眼下不读它,
  // 发布结果没变; 但那是作者写下的内容, 宁可多问一句
  'gfm-code-fence'
])

describe.each(
  kunMarkdownCorpus.map((entry) => [entry.id, entry.markdown] as const)
)('门禁 %s', (id, markdown) => {
  it('没判成有损的, 写回后发布结果不变', async () => {
    const written = roundTrip(markdown)
    const verdict = classifyKunRoundTrip(markdown, written)
    const same =
      withoutFootnoteScope(await publish(written)) ===
      withoutFootnoteScope(await publish(markdown))

    expect(verdict.kind === 'lossy' || same).toBe(true)
    expect(verdict.kind === 'lossy').toBe(KNOWN_LOSSY.has(id))
  })
})

// 在结尾多按几次回车 (或按两次回车退出列表), 编辑器写出来的结尾就带 `<br />`。这份原文
// 再读进来写出去会少一个: 不能因此变成只读, 再说一句「发布出来会不一样」
describe('编辑器自己写出的结尾空段落', () => {
  it.each([
    ['段落', '前面一段'],
    ['标题', '## 标题'],
    ['列表', '* 甲\n* 乙'],
    ['引用', '> 引用'],
    ['代码块', '```\ncode\n```'],
    ['脚注', '正文[^a]\n\n[^a]: 甲'],
    ['短代码', '::kun-link{href="https://a.example" text="正版"}']
  ])('%s后面: 门禁不判有损, 发布结果不变', async (_name, content) => {
    const published = withoutFootnoteScope(await publish(content))

    for (const blanks of [1, 2, 3]) {
      const source = `${content}\n${'\n<br />\n'.repeat(blanks)}`
      const written = roundTrip(source)

      // 反空转: 往返不再少一个的话, 这一组就什么也没测
      expect(written).not.toBe(source)
      expect(classifyKunRoundTrip(source, written)).toEqual({
        kind: 'equivalent'
      })
      expect(withoutFootnoteScope(await publish(source))).toBe(published)
      expect(withoutFootnoteScope(await publish(written))).toBe(published)
    }
  })
})

// 本机库里的全部简介过一遍, 编辑器写回后发布结果会变的只有一篇, 是下面这种写法: 编辑器按
// 固定的次序写标记, 加粗套斜体写回成斜体套加粗, 看着一样, 标签的嵌套变了。
// 哪天不变了这里会红, 那时换一种仍然有损的写法, 门禁不能没有反例
describe('门禁拦得住眼下真实存在的有损往返', () => {
  it('加粗套斜体', () => {
    const markdown = '无论被**_\\_ 或\\__** 多少次'

    expect(classifyKunRoundTrip(markdown, roundTrip(markdown)).kind).toBe(
      'lossy'
    )
  })
})
