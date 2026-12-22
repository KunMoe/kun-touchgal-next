import { describe, expect, it } from 'vitest'
import { KUN_MARKDOWN_PROFILES } from '~/server/render/profiles'
import {
  KUN_ROUND_TRIP_DIRECTIVES,
  classifyKunRoundTrip
} from '~/utils/markdown/roundTrip'

// 这里的「写回」一侧是手写的, 守的是判定本身。拿真实编辑器的输出逐条对照发布结果的
// 那一组在 components/kun/milkdown/__tests__/markdownRoundTrip.test.ts

it('按简介的发布形态解析指令', () => {
  expect(KUN_ROUND_TRIP_DIRECTIVES).toBe(
    KUN_MARKDOWN_PROFILES.introduction.directives
  )
})

describe('逐字相同', () => {
  it.each([
    ['结尾多一个换行', '## 简介\n\n正文', '## 简介\n\n正文\n'],
    ['结尾少了空白', '正文\n\n  \n', '正文\n'],
    ['完全一样', '* a\n* b\n', '* a\n* b\n'],
    ['只有一个 CR 的旧式换行', '第一行\r第二行', '第一行\n第二行\n'],
    // 存量的简介大半是 CRLF, 两个编辑器都只写 LF
    [
      '换行是 CRLF',
      '第一行\r\n第二行\r\n\r\n* a\r\n* b',
      '第一行\n第二行\n\n* a\n* b\n'
    ]
  ])('%s', (_name, source, written) => {
    expect(classifyKunRoundTrip(source, written)).toEqual({ kind: 'identical' })
  })
})

describe('写法不同, 发布结果相同', () => {
  it.each([
    ['列表记号', '- a\n- b', '* a\n* b\n'],
    ['有序列表的分隔符', '1) a\n2) b', '1. a\n2. b\n'],
    ['强调记号', '_强调_ 与 __加粗__', '*强调* 与 **加粗**\n'],
    ['下划线式标题', '标题\n===\n\n正文', '# 标题\n\n正文\n'],
    ['分隔线', '上\n\n- - -\n\n下', '上\n\n***\n\n下\n'],
    ['缩进代码块', '说明\n\n    code\n', '说明\n\n```\ncode\n```\n'],
    ['硬换行', '第一行  \n第二行', '第一行\\\n第二行\n'],
    [
      '表格的分隔行',
      '| a | b |\n|---|:-:|\n| 1 | 2 |',
      '| a |  b  |\n| - | :-: |\n| 1 |  2  |\n'
    ],
    [
      '引用式链接',
      '见 [官网][1] 与 [官网][1]\n\n[1]: https://a.example "标题"',
      '见 [官网](https://a.example "标题") 与 [官网](https://a.example "标题")\n'
    ],
    [
      '引用式图片',
      '![封面][cover]\n\n[cover]: https://a.example/a.webp',
      '![封面](https://a.example/a.webp)\n'
    ],
    [
      '自动链接',
      '<https://a.example/x>',
      '[https://a.example/x](https://a.example/x)\n'
    ],
    ['文首的空行', '\n\n正文', '正文\n'],
    ['CRLF 加别的写法', '- a\r\n- b\r\n', '* a\n* b\n'],
    ['存量里转义过的冒号', '时间 10\\:30 开始', '时间 10:30 开始\n'],
    [
      '短代码的空属性',
      '::kun-link{href="" text="点我前往购买"}',
      '::kun-link{href text="点我前往购买"}\n'
    ],
    [
      '短代码上发布不读的标签与属性',
      '::kun-link[标签]{href="https://a.example" text="正版" class="x"}',
      '::kun-link{href="https://a.example" text="正版"}\n'
    ],
    ['没登记的指令按原文转义', '::foo{bar=1}', '\\::foo{bar=1}\n'],
    [
      '正文网址里的冒号多了转义',
      '访问 https://a.example/x 即可',
      '访问 https\\://a.example/x 即可\n'
    ],
    [
      '链接地址里的冒号多了转义',
      '[官网](https://a.example)',
      '[官网](https\\://a.example)\n'
    ]
  ])('%s', (_name, source, written) => {
    expect(classifyKunRoundTrip(source, written)).toEqual({
      kind: 'equivalent'
    })
  })
})

// 编辑器把空段落写成单独成块的 `<br />`, 文档结尾的最后一个空段落不写: 同一份原文
// 读写一次, 结尾就少一个。发布端不输出原始 HTML, 多一个少一个都一样
describe('文档结尾的空段落', () => {
  it.each([
    ['段落后面', '前文\n\n<br />\n', '前文\n'],
    ['标题后面', '## 标题\n\n<br />\n', '## 标题\n'],
    ['退出列表', '* 甲\n* 乙\n\n<br />\n', '* 甲\n* 乙\n'],
    ['不止一个', '前文\n\n<br />\n\n<br />\n', '前文\n\n<br />\n'],
    ['整篇只有空段落', '<br />\n', ''],
    ['别的写法', '前文\n\n<BR>  \n\n<br/>\n', '前文\n'],
    [
      '后面只剩链接定义',
      '[官网][r]\n\n<br />\n\n[r]: https://a.example',
      '[官网](https://a.example)\n'
    ],
    ['CRLF', '前文\r\n\r\n<br />\r\n', '前文\n']
  ])('%s: 少一个不算变', (_name, source, written) => {
    expect(classifyKunRoundTrip(source, written)).toEqual({
      kind: 'equivalent'
    })
  })

  it('正文同时变了时, 只列出正文', () => {
    expect(classifyKunRoundTrip('前文\n\n<br />\n', '别的\n')).toEqual({
      kind: 'lossy',
      excerpts: ['前文']
    })
  })

  // 只放过结尾的占位: 作者自己写的 HTML、夹在正文中间的空行少了, 仍要问一句
  it.each([
    ['结尾是别的 HTML', '前文\n\n<div>甲</div>\n', '前文\n'],
    ['结尾的 HTML 里不只有 br', '前文\n\n<br /><b>甲</b>\n', '前文\n'],
    ['空行夹在正文中间', '前文\n\n<br />\n\n后文\n', '前文\n\n后文\n']
  ])('%s: 仍算有损', (_name, source, written) => {
    expect(classifyKunRoundTrip(source, written).kind).toBe('lossy')
  })
})

// 上游序列化器出过的三次事, 每次都是整篇悄悄进库
describe('发布结果会变', () => {
  it('没有标题的图片被吞掉', () => {
    expect(
      classifyKunRoundTrip(
        '介绍\n\n![](https://a.example/x.webp)\n\n结尾',
        '介绍\n\n结尾\n'
      )
    ).toEqual({ kind: 'lossy', excerpts: ['![](https://a.example/x.webp)'] })
  })

  it('紧凑列表被写成松散的', () => {
    expect(classifyKunRoundTrip('- a\n- b', '* a\n\n\n* b\n')).toEqual({
      kind: 'lossy',
      excerpts: ['- a\n- b']
    })
  })

  // 同一次事故里, 正文与链接地址上多出来的反斜杠发布端会按转义读回 (见上一组),
  // 短代码的属性不会: 地址不再合格, 整行退成文字
  it('短代码属性里的冒号被加上反斜杠', () => {
    const source = '::kun-video{src="https://a.example/x.mp4"}'

    expect(
      classifyKunRoundTrip(
        source,
        '::kun-video{src="https\\://a.example/x.mp4"}\n'
      )
    ).toEqual({ kind: 'lossy', excerpts: [source] })
  })

  // 本机库里 14335 篇简介, 编辑器写回后发布结果会变的只有两篇, 就是下面两种写法
  it('加粗套斜体、里面是转义的下划线: 记号被写错了位置', () => {
    expect(
      classifyKunRoundTrip(
        '无论被**_\\_ 或\\__** 多少次',
        '无论被_**\\_ 或\\_**_ 多少次\n'
      ).kind
    ).toBe('lossy')
  })

  it('行内 HTML 前面的换行被写成空格', () => {
    expect(
      classifyKunRoundTrip(
        '如下：\n<b>甲</b>\n结尾',
        '如下： <b>甲</b>\n结尾\n'
      )
    ).toEqual({ kind: 'lossy', excerpts: ['如下：\n'] })
  })

  // 全角空格是正文, 不是可以略去的结尾空白
  it('结尾的全角空格没了', () => {
    expect(classifyKunRoundTrip('文字　', '文字\n').kind).toBe('lossy')
  })

  it('文字变了', () => {
    expect(classifyKunRoundTrip('前文\n\n正文', '前文\n\n正 文\n')).toEqual({
      kind: 'lossy',
      excerpts: ['正文']
    })
  })

  it('引用式链接换了目标', () => {
    expect(
      classifyKunRoundTrip(
        '[官网][1]\n\n[1]: https://a.example',
        '[官网](https://b.example)\n'
      ).kind
    ).toBe('lossy')
  })

  it('脚注对到了另一条', () => {
    expect(
      classifyKunRoundTrip(
        '正文[^a]\n\n[^a]: 甲\n\n[^b]: 乙',
        '正文[^b]\n\n[^a]: 甲\n\n[^b]: 乙\n'
      ).kind
    ).toBe('lossy')
  })

  it('短代码的地址变了', () => {
    expect(
      classifyKunRoundTrip(
        '::kun-link{href="https://a.example" text="正版"}',
        '::kun-link{href="https://b.example" text="正版"}\n'
      ).kind
    ).toBe('lossy')
  })
})

// 同名的定义, 发布端只认第一条
describe('重复的链接定义', () => {
  const source =
    '[官网][r]\n\n[r]: https://one.example\n\n[r]: https://two.example'

  it('写成第一条的地址, 发布结果不变', () => {
    expect(
      classifyKunRoundTrip(source, '[官网](https://one.example)\n')
    ).toEqual({ kind: 'equivalent' })
  })

  it('写成后一条的地址, 链接换了去处', () => {
    expect(
      classifyKunRoundTrip(source, '[官网](https://two.example)\n').kind
    ).toBe('lossy')
  })
})

// 发布端按原文字符串与树深判渲染预算, 超出的整篇退成纯文本
// (utils/markdown/markdownBudget.ts)。写法一变, 同样的内容可能落到预算的另一边
describe('渲染预算', () => {
  const lines = (line: (index: number) => string) =>
    Array.from({ length: 1100 }, (_, index) => line(index)).join('\n')

  // 裸网址被写成带方括号的链接: 树一样, 一段里的方括号却过了上限
  const bare = lines((index) => `- 官网 www.a${index}.example`)
  const bracketed = lines(
    (index) => `* 官网 [www.a${index}.example](http://www.a${index}.example)`
  )

  it('写回的那一份超出成本上限', () => {
    expect(classifyKunRoundTrip(bare, `${bracketed}\n`)).toEqual({
      kind: 'lossy',
      excerpts: []
    })
  })

  it('原文超出、写回的那一份回到上限以内, 同样算变了', () => {
    expect(classifyKunRoundTrip(bracketed, `${bare}\n`).kind).toBe('lossy')
  })

  it('两边都超出时显示的就是原文本身: 逐字相同才算没变', () => {
    expect(classifyKunRoundTrip(bracketed, `${bracketed}\n`)).toEqual({
      kind: 'identical'
    })
    expect(
      classifyKunRoundTrip(bracketed, `${bracketed.replace('* ', '- ')}\n`).kind
    ).toBe('lossy')
  })

  // 树深按方言变换之前的树算: 没填地址的短代码发布时不显示, 但它带着的标签多占一层。
  // 编辑器写回时不带标签, 原文超出结构上限、写回的那一份没有
  it('只有一边超出结构上限', () => {
    const nested = (directive: string) => `${'>'.repeat(127)} ${directive}`

    expect(
      classifyKunRoundTrip(
        nested('::kun-link[标签]{href="" text="正版"}'),
        `${nested('::kun-link{href text="正版"}')}\n`
      ).kind
    ).toBe('lossy')
    // 对照: 少一层引用, 两边都在上限以内, 发布结果相同
    expect(
      classifyKunRoundTrip(
        nested('::kun-link[标签]{href="" text="正版"}').slice(1),
        `${nested('::kun-link{href text="正版"}').slice(1)}\n`
      )
    ).toEqual({ kind: 'equivalent' })
  })
})

describe('指给用户看的片段', () => {
  it('列表里只有一项对不上时, 给出那一项而不是整张列表', () => {
    expect(
      classifyKunRoundTrip('- 甲\n- 乙\n- 丙', '* 甲\n* 乙乙\n* 丙\n')
    ).toEqual({ kind: 'lossy', excerpts: ['乙'] })
  })

  it('引用里的段落同理', () => {
    expect(
      classifyKunRoundTrip('> 第一段\n>\n> 第二段', '> 第一段\n>\n> 第 二 段\n')
    ).toEqual({ kind: 'lossy', excerpts: ['第二段'] })
  })

  it('写回去多出一块时, 指向它前面那一块', () => {
    expect(classifyKunRoundTrip('甲\n\n乙', '甲\n\n多出来的\n\n乙\n')).toEqual({
      kind: 'lossy',
      excerpts: ['甲']
    })
  })

  it('最多三处, 每处按码点截到 80 个字符', () => {
    const long = '😀'.repeat(100)
    const verdict = classifyKunRoundTrip(
      [long, 'b', 'c', 'd'].join('\n\n'),
      'x\n\ny\n\nz\n\nw\n'
    )

    expect(verdict).toEqual({
      kind: 'lossy',
      excerpts: [`${'😀'.repeat(80)}…`, 'b', 'c']
    })
  })

  it('文档开头有 BOM 时片段不错位', () => {
    expect(classifyKunRoundTrip('\ufeff甲\n\n乙', '甲\n\n丙\n')).toEqual({
      kind: 'lossy',
      excerpts: ['乙']
    })
  })

  it('原文是空的', () => {
    expect(classifyKunRoundTrip('', '多出来的\n')).toEqual({
      kind: 'lossy',
      excerpts: []
    })
  })
})
