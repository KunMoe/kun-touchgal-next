import { sliceCodePoints } from '~/utils/text/unicode'
import { createKunSyntaxProcessor } from './kunSyntax'
import {
  MARKDOWN_MAX_TREE_DEPTH,
  exceedsCostFuse,
  treeDepthExceeds
} from './markdownBudget'

// 可视化编辑器的无损门禁: 一份原文经编辑器「读进来再写出去」之后, 发布出来还是不是
// 同一样东西。
//
// 编辑器只能整篇重写。写法被统一 (`- ` 变 `* `、引用式链接变行内) 无所谓; 要拦的是
// 内容真的变了。上游的序列化器出过这种事: 紧凑列表被写成松散的, 没有标题的图片整张
// 被吞, 地址里的冒号被加上反斜杠 —— 每一次都是悄悄进库, 靠升级时有人冒烟才发现。
//
// 判定在 markdown 语法树上做, 用的是发布管线的同一段语法 (kunSyntax.ts)。发布管线在
// 语法之后只读这棵树, 所以两棵树在「它读得到的内容」上相同, 发布结果就相同: 判成
// 「等价」的不会错。判不准只会偏向「有损」, 那一侧交给用户看过再定

export type KunRoundTripVerdict =
  // 除了结尾的空白, 逐字相同
  | { kind: 'identical' }
  // 写法不同, 发布结果相同
  | { kind: 'equivalent' }
  // 发布结果会变。excerpts 是原文里对不上的那几处, 给用户看的; 定位不到时可以是空的
  | { kind: 'lossy'; excerpts: string[] }

// 简介的发布形态, 即 server/render/profiles.ts 的 introduction.directives (那张表在
// 服务端, 这里进客户端的包, 取不到; roundTrip.test.ts 核对两边一致)
export const KUN_ROUND_TRIP_DIRECTIVES = 'render'

const EXCERPT_LIMIT = 3
const EXCERPT_CHARS = 80

interface MdNode {
  type: string
  children?: MdNode[]
  position?: { start: { offset?: number }; end: { offset?: number } }
  [field: string]: unknown
}

type Definitions = Map<string, MdNode>

interface Side {
  nodes: MdNode[]
  definitions: Definitions
}

const syntax = createKunSyntaxProcessor(KUN_ROUND_TRIP_DIRECTIVES).freeze()

// 发布端的渲染预算 (server/render/renderKunMarkdown.ts): 解析之前按原文字符串判成本,
// 解析之后、方言变换之前按树深判结构, 超出的整篇退成纯文本。这两样在下面比的树上
// 看不出来 (写回的那一份只是多了些方括号), 所以照发布端的顺序各判一次; 超出预算的
// 返回 null
const parseWithinBudget = (markdown: string) => {
  if (exceedsCostFuse(markdown)) {
    return null
  }
  const tree = syntax.parse(markdown)
  if (treeDepthExceeds(tree, MARKDOWN_MAX_TREE_DEPTH)) {
    return null
  }
  // 原文要一并交给 run: 指令方言靠它把没登记的指令还原成原文
  return syntax.runSync(tree, markdown) as unknown as MdNode
}

// 同名的定义以第一条为准, 与发布管线相同
const collectDefinitions = (node: MdNode, into: Definitions = new Map()) => {
  if (node.type === 'definition') {
    const identifier = String(node.identifier)
    if (!into.has(identifier)) {
      into.set(identifier, node)
    }
  }
  node.children?.forEach((child) => collectDefinitions(child, into))
  return into
}

// 定义本身不输出, 它的内容在引用处比
const visible = (node: MdNode) =>
  (node.children ?? []).filter((child) => child.type !== 'definition')

// 编辑器把空段落写成单独成块的 `<br />`, 读的时候各种写法的 `<br>` 都认
const isBlankLine = (node: MdNode) =>
  node.type === 'html' && /^<br\s*(?:\/\s*)?>$/i.test(String(node.value).trim())

// 文档最外层要比的节点, 不含结尾的空段落。编辑器不写文档的最后一个空段落 (那是留给
// 光标的), 所以它自己写出的 `<br />` 结尾再读写一次就少一个; 原始 HTML 发布时不输出,
// 少一个发布结果不变。只放过结尾: 夹在正文中间的空行与别的 HTML 编辑器都会留着, 少了
// 就是别处出了问题
const visibleRoot = (root: MdNode) => {
  const nodes = visible(root)
  let end = nodes.length
  while (end > 0 && isBlankLine(nodes[end - 1])) {
    end--
  }
  return nodes.slice(0, end)
}

// 一个节点里发布管线读得到的内容, 键按字典序排好以便直接比字符串。
// 不读的有三样: 位置 (只在语法阶段内部用来还原指令的原文, 到这里已经用完)、label
// (identifier 规范化之前的原样, 发布只认 identifier)、值为空的字段
const project = (node: MdNode, definitions: Definitions): unknown => {
  if (node.type === 'leafDirective') {
    // 短代码发布时整个由登记过的属性生成, 原始属性与方括号里的标签都不读
    const kun = (node.data as { kun?: unknown } | undefined)?.kun
    return { kun, type: node.type }
  }

  const shape: Record<string, unknown> = {}
  for (const [field, value] of Object.entries(node)) {
    if (
      field === 'position' ||
      field === 'label' ||
      value === null ||
      value === undefined
    ) {
      continue
    }
    shape[field] =
      field === 'children'
        ? visible(node).map((child) => project(child, definitions))
        : value
  }

  // 引用式的链接与图片, 发布出来与行内写法相同
  const definition =
    node.type === 'linkReference' || node.type === 'imageReference'
      ? definitions.get(String(node.identifier))
      : undefined
  if (definition) {
    delete shape.identifier
    delete shape.referenceType
    shape.type = node.type === 'linkReference' ? 'link' : 'image'
    shape.url = definition.url
    if (definition.title !== null && definition.title !== undefined) {
      shape.title = definition.title
    }
  }

  return Object.fromEntries(
    Object.entries(shape).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  )
}

const keyOf = (node: MdNode, definitions: Definitions) =>
  JSON.stringify(project(node, definitions))

// 比较两边的一列兄弟节点, 把原文里对不上的节点收进 found, 返回有没有对不上的。
// 先各自去掉相同的头尾; 剩下的恰好是一对同样的容器 (同一张列表、同一段引用) 时再往里
// 找: 给用户看的应当是出事的那一项, 不是整张列表
const collectChanged = (
  source: Side,
  normalized: Side,
  parent: MdNode | null,
  found: MdNode[]
): boolean => {
  const a = source.nodes.map((node) => keyOf(node, source.definitions))
  const b = normalized.nodes.map((node) => keyOf(node, normalized.definitions))

  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) {
    head++
  }
  let tailA = a.length
  let tailB = b.length
  while (tailA > head && tailB > head && a[tailA - 1] === b[tailB - 1]) {
    tailA--
    tailB--
  }
  if (tailA === head && tailB === head) {
    return false
  }

  if (tailA - head === 1 && tailB - head === 1) {
    const [before, after] = [source.nodes[head], normalized.nodes[head]]
    const sameContainer =
      before.children &&
      after.children &&
      keyOf({ ...before, children: [] }, source.definitions) ===
        keyOf({ ...after, children: [] }, normalized.definitions)
    if (sameContainer) {
      return collectChanged(
        { nodes: visible(before), definitions: source.definitions },
        { nodes: visible(after), definitions: normalized.definitions },
        before,
        found
      )
    }
  }

  // 原文这一侧没有对应的节点 (写回去的内容凭空多了一块): 指给用户看它所在的容器,
  // 在最外层就指它前面那一块
  const changed =
    tailA > head
      ? source.nodes.slice(head, tailA)
      : [parent ?? source.nodes[head - 1] ?? source.nodes[head]]
  for (const node of changed) {
    // 还原出来的指令行没有位置, 退到它所在的容器
    const located = node?.position ? node : parent
    if (located?.position && !found.includes(located)) {
      found.push(located)
    }
  }
  return true
}

// 换行写成 CRLF 还是 LF, 发布出来没有区别 (浏览器解析 HTML 时一律当作 LF)。存量的
// 简介大半是 CRLF, 而两个编辑器都只写 LF
const withLineFeeds = (markdown: string) => markdown.replace(/\r\n?/g, '\n')

// 文档结尾的空格、制表符与换行不进发布结果。不用 trimEnd: 它连全角空格、不换行
// 空格也去掉, 而那些是正文
const withoutTail = (markdown: string) => markdown.replace(/[ \t\n]+$/, '')

export const classifyKunRoundTrip = (
  original: string,
  written: string
): KunRoundTripVerdict => {
  const source = withLineFeeds(original)
  const normalized = withLineFeeds(written)
  if (withoutTail(source) === withoutTail(normalized)) {
    return { kind: 'identical' }
  }

  const before = parseWithinBudget(source)
  const after = parseWithinBudget(normalized)
  if (!before || !after) {
    // 有一边发布出来是整篇纯文本, 另一边不是; 两边都是的话, 显示的就是原文本身,
    // 而原文不一样
    return { kind: 'lossy', excerpts: [] }
  }
  const found: MdNode[] = []
  const changed = collectChanged(
    { nodes: visibleRoot(before), definitions: collectDefinitions(before) },
    { nodes: visibleRoot(after), definitions: collectDefinitions(after) },
    null,
    found
  )
  if (!changed) {
    return { kind: 'equivalent' }
  }

  // 解析器跳过文档开头的 BOM, 节点位置是按去掉它之后算的
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  const excerpts = found.slice(0, EXCERPT_LIMIT).map((node) => {
    const raw = text.slice(
      node.position?.start.offset,
      node.position?.end.offset
    )
    const excerpt = sliceCodePoints(raw, EXCERPT_CHARS)
    return excerpt.length < raw.length ? `${excerpt}…` : excerpt
  })
  return { kind: 'lossy', excerpts }
}
