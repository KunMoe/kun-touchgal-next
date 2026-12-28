---
paths:
  - 'components/kun/milkdown/**'
  - 'utils/markdown/**'
  - 'server/render/**'
  - 'styles/editor.css'
  - 'components/edit/create/CreateGame.tsx'
  - 'components/edit/create/GameIntroduction.tsx'
  - 'components/edit/rewrite/RewriteGame.tsx'
  - 'patches/@milkdown__plugin-automd*'
---

# 简介编辑器（代码编辑与可视化编辑）

入口是 `components/kun/milkdown/DualEditorProvider.tsx`，调用方是建档的 `GameIntroduction.tsx` 与重写的 `RewriteGame.tsx`。代码编辑是 CodeMirror，可视化编辑是 milkdown。简介里的视频见 `video-player.md`，发布页怎样渲染见 `rich-text.md`，表单 store 见 `edit-game-form.md`。

## 怎样接进表单

- `value` 是父组件订阅得到的原文，不要换成渲染时现读的 getter；`onChange` 的引用要稳定，它是 CodeMirror 初始化 effect 的依赖。
- 两个编辑器同一时刻只挂一个（`destroyInactiveTabPanel`），不要做成保活：可视化编辑器只在挂载时读一次 `value`，它活着的时候不能有别的写入者。

## 原文归作者：写回规则

- 代码编辑把用户改成什么就写回什么，只把换行统一成 LF。可视化编辑器只会把整篇文档重新序列化成它自己的写法，所以只在用户确实改了内容时才写。
- 一个编辑器实例从挂载到销毁是一次会话（`visualSession.ts` 的 `createKunVisualSession`），写回表单的出口只有它的 `write`，规则是 `writeBackRule.ts` 的 `decideKunWriteBack`：序列化结果等于基线就是没改，表单保持（撤销回原状时拿回）原文字节；偏离基线才写回序列化结果。
- 基线取会话建立那一刻视图文档的序列化，不另解析一遍原文。
- 判据只看序列化结果，不要改成在 listener 里按事务的来源筛：只打开「编辑预览」、或点一下编辑区，插件自己就会改文档，原文会被整篇改写。

## `EditorProvider.tsx` 里的接线

- 建会话之前空转的那一次事务（`addToHistory: false`）不要删：它让 `plugin-trailing` 补的空段落先落定。去掉之后，用户第一次点进首段就会让 automd 把那一块去掉转义重读，`\*注意\*` 的字面星号变成强调，一个字没打，发布结果就变了。
- 写回的时机有三个：插件自带的 200ms 防抖、编辑器失焦、本组件 layout effect 的清理（接住最后 200ms 的输入）。
- 最后一个不要挪进 `listener.destroy`：那时各用户插件已经清理完，空行占位 `<br />` 写不出来，只看一眼再切走，表单里的 `<br />` 就没了。
- 初始化失败时 `@milkdown/react` 只把异常打到控制台，所以这里显示一句提示并把编辑区藏起来。

## 往返门禁（`utils/markdown/roundTrip.ts`）

会话建立时 `classifyKunRoundTrip(原文, 基线)` 判一次，结果有三种：

- 逐字相同：不计结尾的空格、制表符、换行，也不计 CRLF 与 LF 之别。
- 等价：写法不同、发布结果相同，工具栏下常驻一行提示。
- 有损：发布结果会变。编辑器只读、工具栏不出现，`LossyNotice.tsx` 列出原文里对不上的片段，点「接受改写并编辑」之后才可写。

维护它时：

- 门禁唯一不能犯的错，是把发布结果会变的判成不有损。投影里不比的东西（位置、`label`、空值字段、短代码的原始属性与方括号标签、文档结尾单独成块的 `<br>`）每一样都必须是发布管线不读的。
- 给发布管线加会读新字段的插件（例如读代码围栏 `meta` 的高亮）、让它输出原始 HTML、或加新的预算时，回来核对上面这张单子。
- 结尾的 `<br>` 只放过文档最外层的（编辑器不写最后一个空段落，多按几次回车就会误判成有损），夹在正文中间的空行与别的 HTML 照比。
- 语法阶段取自 `utils/markdown/kunSyntax.ts` 的 `createKunSyntaxProcessor`，服务端渲染（`server/render/processor.ts`）与它共用。要加一种语法只加在那里，不要在处理器里另接。
- 渲染预算在 `utils/markdown/markdownBudget.ts`，两边共用，所以不在 `server/` 下。它要在原文字符串与方言变换之前的树上判，不逐字相同的一对里任一侧超出即有损。
- 字节上限不在门禁内：写回之后超限的，提交时由 `validations/edit.ts` 拒收；原文超限、写回之后不超的会被放行（发布从纯文本降级变成正常渲染）。
- `components/kun/milkdown/__tests__/markdownRoundTrip.test.ts` 拿真实编辑器的输出逐条对照发布结果，有损的语料登记在 `KNOWN_LOSSY`（拿库里约 1.5 万篇简介校准过：判成不有损的发布结果无一改变，有损的只有一篇，是加粗套斜体，标签的嵌套变了）。升级 milkdown / prosemirror / remark 一族之后变红，新冒出来的「有损」先当上游序列化器的回归去查，不要直接加进名单。

## 补丁、依赖钉与 automd

- `pnpm-workspace.yaml` 的 overrides 里 `mdast-util-to-markdown` 与 `mdast-util-gfm-strikethrough` 两条不要删，否则贴着正文的中文标点加粗会发布成字面星号（理由在那里的注释）。
- 正确写回的样子是 `**注意：**&#x5148;看说明`，紧挨着标记的那个字写成字符引用。代码编辑里看得到这种写法，是预期的，不要当乱码清掉。
- `@milkdown/plugin-automd` 带着本站补丁（`patches/`）：重读段落时只把 mailto 链接与紧跟的文字合并，上游对任何链接都合并，会把链接后面的文字吞进链接。由 `automdLinkBoundary.test.ts` 守护，升级 milkdown 时先看它红不红，再决定补丁的去留。
- `plugins/components/inlineSync.ts` 的 `configureKunInlineSync` 让 automd 在加粗打了一半（`**重点*`）时跳过一次重读，否则加粗变成斜体。判据比的是重读之后的文字，不要改成只看光标前面像不像打了一半（`*2**3*`、`**a*b**` 的末尾也像）。由 `typedStrong.test.ts` 守护，它把输入规则与 automd 一起跑。

## 版式

- 宿主的两张卡片（`CreateGame.tsx`、`RewriteGame.tsx`）不能是滚动容器：`Card` 写 `overflow-clip`，`CardBody` 写 `overflow-visible`。可视化工具栏（`plugins/Menu.tsx`）与代码模式的搜索面板靠 `position: sticky` 贴住视口。比卡片宽的内容由编辑器自己折行或横向滚动。
- 编辑区的 `white-space` 是 `pre-wrap`，不要改成 `pre-line`：链接后面打的空格会被存成 U+00A0 或吞掉。所以连续空格在编辑器里照原样显示、发布页合并。
- `styles/editor.css` 只由懒加载块 `components/kun/milkdown/EditorImpl.tsx` 导入，不写进 `styles/index.css`；单独编译，主题与变体经 `@reference './tailwind.css'` 取用。客户端导航后它不会卸载，选择器一律以 `.milkdown` 开头。别的本地样式表仍只从 `styles/index.css` 进入，见 `ui-styles.md`（两条都由 `styles/__tests__/no-local-stylesheet-import.test.ts` 执法）。

## 已知限制（裁定维持现状）

光标在带转义符号的块里时，任何改到文档的操作（打一个字，或在结尾的空段落里按退格这种看上去什么都没变的按键）都会让 automd 把整块去掉转义重读，成对的字面符号变成标记，界面上没有提示；库里约 12 篇有这样的块。这是 automd 的既有行为，门禁只在会话建立时判、看不到。不要为它去掉 automd：输入时的 markdown 转换靠的就是它。

## 浏览器冒烟

没有 DOM 测试层。会话、写回规则与门禁有单测，改 `EditorProvider.tsx` 的接线（空转事务、三个写回时机）之后逐项过一遍。开发模式的严格模式会把编辑器建两遍，生产构建只建一遍，两边各跑一次：

- 带标题且结尾不是段落的介绍、用 `- ` 的列表、带 `<br />` 空行的介绍：只打开「编辑预览」，以及再点一下编辑区，表单里的原文逐字节不变。
- 没有标题、结尾是列表、首段写着 `\*注意\*` 的介绍：点一下首段，原文不变。
- 输入后立刻切回代码编辑，或立刻点「提交」：刚打的字还在。
- 打一个字再撤销：表单拿回原文字节。
- 有损的介绍（围栏写成 `js {1-3}` 的代码块）：先只读，接受之后才写得进去。
- 重写页只看一眼就提交：请求体里的介绍与库里相同。

动版式那几处之后看：

- 长文档滚动时工具栏贴在顶栏下面，往上移动光标不落到工具栏底下（`EditorProvider.tsx` 的 `scrollThreshold` / `scrollMargin`）。
- 代码模式的搜索面板贴住视口底边，往上跳的结果不被顶栏挡住（`codemirror/pageViewport.ts`）。
- 宽表格的最后一格够得着。
