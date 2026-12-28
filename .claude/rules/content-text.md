---
paths:
  - 'server/content/text.ts'
  - 'server/content/__tests__/text*.ts'
  - 'server/game/comment/html.ts'
  - 'server/content/comment/publish.ts'
  - 'server/message/createMentionMessage.ts'
  - 'server/moderation/view.ts'
  - 'server/search/document.ts'
  - 'utils/markdownToText.tsx'
  - 'app/api/admin/comment/**'
  - 'app/api/admin/report/**'
  - 'app/api/user/profile/comment/**'
  - 'app/api/game/comment/like/**'
  - 'app/api/game/moyu/**'
---

# 用户内容的纯文本，与鲲补丁备注的渲染

页面上的富文本怎样显示见 `rich-text.md`；索引文本的规整见 `search-index.md`。

## 纯文本只从已净化 HTML 派生（`server/content/text.ts`）

- 适用于作品页与资源页的描述、评论预览与摘要、举报预览、站内信里引用的评论、搜索文本。
- `kunHtmlToText(html, 'display' | 'audit')` 有两种投影：
  - `display` 给人看：不带链接与图片地址，跳过外链卡片与视频占位。
  - `audit` 给审核看：读者点得到、看得到的地址都留着，举报预览与送审视图用它。
- 截断用按码点的 `kunExcerpt(text, n)`，长度由调用点按产品需要定。拿不到可信 HTML 时回退 `kunRawText`：只折叠空白，不重新解释 markdown 语法。
- 全仓只有这个文件导入 html-to-text（`kun/inv-content-01`）。服务端与 metadata 不用 `utils/markdownToText`（`kun/inv-content-02`），它只剩客户端的字数提示与可信的站内文章在用。
- 改 `display` 的转换选项会改变搜索文档的摘要，部署后的对账会把文本变了的文档全部重投，不另设文本版本号。

## 评论的文本（`server/game/comment/html.ts`）

- 只经 `commentText` / `commentExcerpt`：落库 HTML 的版本可信就投影，否则退回原文，不重渲染，列表与通知不会被一条渲染失败的评论拖垮。读它的查询要同时 select `content`、`content_html`、`content_html_version`。
- 后台评论列表的摘要与编辑响应里的 `contentExcerpt` 出自同一个 `adminCommentExcerpt`，客户端不另算。
- 评论点赞取消时，早期只链到作品页的旧通知按它当时写入的正文（原文前 107 个 UTF-16 码元）匹配，不要改成 `notice.content`：库里还有这样的存量通知。

## 搜索文本

- 取简介 profile 的渲染产物，渲染时传 `cache: false`：对账一次构建全部文档，不该写满渲染缓存。渲染不出来的退回原文。

## 鲲补丁（moyu）备注（`app/api/game/moyu/service.ts`）

- 备注是别的站点用户写的 markdown，在写列表缓存之前用资源备注的 profile 渲染成 `noteHtml` 下发。应答里没有 `note` 原文，浏览器里也没有 markdown 管线与 DOMPurify。
- 渲染是同步的 CPU 开销，而上游没有给长度设上限，所以这几道预算都不要去掉：单条只取前 10007 个码点，一份列表合计 5 条写满的量，逐条渲染并在两条之间让出事件循环（不要改回 `Promise.all`）。被截掉的备注末尾带一句说明。
- 缓存键带 `KUN_MARKDOWN_PROFILES.note.version`：渲染策略递增后，旧列表不再被读到。
- `note` 不是字符串的行按没写备注处理。其它意料之外的应答形状按请求失败处理：记日志、回文案、不写缓存。
