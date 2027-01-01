---
paths:
  - 'components/kun/rich-text/**'
  - 'components/kun/external-link/**'
  - 'components/game/comment/CommentContent.tsx'
  - 'components/game/introduction/IntroductionTab.tsx'
  - 'components/game/resource-detail/ResourceDetail.tsx'
  - 'components/game/resource/kun/KunResourceDownload.tsx'
  - 'types/content.ts'
  - 'utils/kunInnerHtml.ts'
  - 'utils/kunLinkNavigation.ts'
  - 'utils/__tests__/kunLinkNavigation.test.ts'
---

# 页面上的富文本与链接去向

已净化的 HTML（简介、评论、资源备注、鲲补丁备注）只有一个落点：`components/kun/rich-text/KunRichText.tsx`。从这些 HTML 取纯文本见 `content-text.md`；简介里的视频见 `video-player.md`。

## 用法

- 写成 `<KunRichText html={…} className=… style=… ref=… />`。`html` 收 `KunSafeHtml`（`types/content.ts`），承载 HTML 的 DTO 字段都带这个品牌；没有内容时用 `KUN_EMPTY_SAFE_HTML`（`server/render/renderKunMarkdown.ts`）。
- 它固定写出 `kun-prose kun-prose-compact`（页面级灯箱按这个类名认领图片；不是富文本的图片容器要进灯箱就写 `data-kun-lightbox`，现在只有作品页的游戏截图），`className` 追加在后面。
- `ref` 给宿主量高度，或在内容上挂自己的交互（简介的视频）。
- 别处不注入 HTML（`kun/inv-richtext-01`：`dangerouslySetInnerHTML`、`srcDoc`、`innerHTML` 一类；例外登记在 lint 里）。
- 不在 React 树之外另起 root：`react-dom/client` 只许 `components/game/introduction/IntroductionTab.tsx` 导入（`kun/inv-richtext-02`），那里点了才挂载的视频持有并卸载自己的 root。

## 维护 `KunRichText`

- 它只渲染一个元素，把外链策略以事件委托（`pointerdown` / `contextmenu` / `focusin`，`click` 兜底）绑在这个元素的生命周期上，按 `a[href]` 认链接，不依赖服务端的标记。
- 静态 `href` 保留原地址，到交互的那一刻才改写成 `/redirect?url=…` 或加上新标签；判为不可用的地址摘掉 `href` 并拦下点击。原地址第一次交互时记进模块级的 `WeakMap`，重复交互从原地址重算。
- 不改 DOM 结构。不要回到「把链接换成 React 组件」的做法：它不幂等，只有图片的链接还会漏掉策略。
- 宿主没有「不接外链策略」的写法，不要给它加开放的增强器接口。

## 链接该去哪

- 只由 `utils/kunLinkNavigation.ts` 的 `resolveKunLinkNavigation(rawHref, policy)` 判定：`KunExternalLink` 在渲染期读它，`KunRichText` 在事件发生时读它。
- `policy` 是站点配置，两处都从 `store/siteConfigStore.ts` 取，不从 userStore 取（见 `site-config.md`）。
- 已知缺口：它只看有没有 http(s) 协议，不把地址解析成 URL 再看主机，反斜杠写法的跨源地址会被当成站内路径。`utils/__tests__/kunLinkNavigation.test.ts` 钉着现状，要修只改这个函数。
- 链接里的图片点一下会同时开灯箱并跳转，是各宿主共有的既有行为。

## 浏览器冒烟

没有 DOM 测试层（vitest 跑在 node 里，不引入 jsdom）。改 `KunRichText` 或四个宿主（评论、简介、资源详情、鲲补丁资源）之后，把下面几项交叉着走一遍：

- 五种链接：文字、只有图片、图文混排、带格式、空文本。
- 跳转页开着、关着，以及域名在排除列表里。
- 评论的剧透：揭示 → 隐藏 → 再揭示之后，链接仍按策略走。
- 简介：视频照常点得开，切走 tab 再切回来之后链接与视频都正常。
