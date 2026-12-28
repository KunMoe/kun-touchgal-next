---
paths:
  - 'utils/game/gameLink.ts'
  - 'utils/game/__tests__/gameLink.test.ts'
  - 'constants/routes/routes.ts'
  - 'components/game/header/*.{ts,tsx}'
  - 'components/game/resource/Tabs.tsx'
  - 'components/game/resource-detail/**'
  - 'components/admin/contentLink.ts'
  - 'components/admin/{moderation,report}/**'
  - 'components/user/{comment,resource,rating}/**'
  - 'server/game/comment/notifications.ts'
  - 'server/content/comment/publish.ts'
  - 'server/message/**'
  - 'app/api/game/**/like/**'
  - 'app/api/game/favorite/**'
  - 'app/api/game/resource/create.ts'
  - 'app/api/admin/resource-apply/**'
  - 'app/*/resource/*/{page.tsx,metadata.ts}'
---

# Galgame 深链

`/[id]` 的 `?tab=` 与 `commentId` / `ratingId` / `resourceId` / `resourceSection` / `folderId` 五个参数，以及资源详情页的路径，构造与解析只在 `utils/game/gameLink.ts`。它是纯模块，不导入 React、`next/navigation` 或服务端模块。

## 拼链接

- 用现成的构造器：`buildCommentLink`、`buildRatingLink`、`buildResourceLink`、`buildResourceDetailPath`、`buildFavoriteNotificationLink`、`buildResourceSectionLink`。模块外的字符串与模板里不写这些参数（`kun/inv-link-01`）。
- lint 看不到用 `URLSearchParams` 拼的参数与插值出来的页签名，也不看路径。别的地址带同名参数一样报，那时改用查询对象。
- 资源详情页的路径 lint 不拦（与对象存储 key 的模板相同），靠约定：全仓一律用 `buildResourceDetailPath`。资源页登记面包屑标题的 `routeKey` 与 `constants/routes/routes.ts` 的归一化必须逐字节相同，两边都经它、归一化按数值 id 拼。
- 资源的分区可以编辑，所以资源链接不带它。只有资源随后会被删掉的拒绝通知用 `buildResourceSectionLink` 带分区，那时它是唯一的线索。

## 落库的链接是持久化接口

- 写进 `user_message.link` 的链接不随代码升级，又同时是 `createDedupMessage` 的去重键，和取消点赞、删除内容时按链接删通知的清理键。
- 所以构造器用模板字面量拼、输出逐字节固定。改参数名、页签名或参数顺序，会让存量站内信静默落空、清理键静默失配。
- 只带不可变的标识：`uniqueId`、`commentId`、`ratingId`、`resourceId`、`folderId`（评论的 `game_id` / `resource_id` 与 `game.unique_id` 创建后没有写者）。
- `folderId` 是收藏通知刻意编入的去重 / 清理键，`/[id]` 不读它。
- 新增一种目标：加一个构造器，再在金样表 `utils/game/__tests__/gameLink.test.ts` 加一行。金样表覆盖历史上写入过的每一种 `/{u}` 形态，断言完整字符串与今天的解析结果。

## 认出存量行

- 存量资源链接永远带着写入时的分区。解析器永久接受 `resourceSection`，但只当提示：落到哪个分区由 `resolveTargetSection` 决定，资源在已加载的列表里就取它当前的分区，找不到才用提示。
- 取消资源点赞按 `resourceLikeLinkVariants` 清理：新形态加两种带分区的存量形态，分区取自冻结的 `LEGACY_RESOURCE_LINK_SECTIONS`，不跟领域词表走。
- 这两样与解析器的兼容分支都不要删，也不要批量改写 `user_message.link`：热表全表扫描，换来的只是变体少两项。
- 已接受的存量缺口：更早只链到游戏页的点赞通知，只有评论点赞按「链接 + 原文截断」认得出，资源与评价的那批在取消点赞时删不到。
- 2025-03 的 `/patch/{id}/…` 旧路由形态今天 404，不属于这份契约。
