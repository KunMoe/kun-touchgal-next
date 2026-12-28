---
paths:
  - 'utils/list/**'
  - 'hooks/useKun{PagedList,InfiniteList,KeyedQuery,ChunkedBatch,ListCore,RefreshOnVisible}.ts'
  - 'components/kun/ListError.tsx'
  - 'components/**/*Container.tsx'
  - 'components/**/*{List,Like}*.tsx'
  - 'components/**/*Follow.tsx'
  - 'components/admin/{stats,user}/**'
  - 'components/admin/AdminUserFilter.tsx'
  - 'components/game/comment/Comments.tsx'
  - 'components/game/rating/Ratings.tsx'
  - 'components/game/resource/Resource.tsx'
  - 'components/game/introduction/term/**'
  - 'components/kun/top-bar/{PointLedger,UserMessageBell}.tsx'
  - 'components/search/Suggestion.tsx'
  - 'components/settings/user/{BlockedTags,LoginSessions}.tsx'
  - 'components/settings/user/appeal/**'
  - 'components/shop/MyOrders.tsx'
---

# 客户端列表：取数、失败与字段归属

服务端的分页写法见 `database-queries.md`；请求本身怎样发、失败怎样返回见 `api-contract.md`。

## 用哪个 hook

取数的生命周期（只让最新请求落地、写后刷新、越界钳制、失败即停、追加去重、删行退页或补齐）只写在 `utils/list/kunListMachine.ts`，组件经四个薄 hook 用它：

- 分页列表 `hooks/useKunPagedList.ts`：`query` 是初始查询，含 `page` 与 `limit`，之后只经 `setQuery` / `setPage` 改；给了 `initial` 就不在挂载时请求。
- 无限滚动 `hooks/useKunInfiniteList.ts`：把哨兵元素的 ref 交给它，加载时机由它判断。
- 单键取数 `hooks/useKunKeyedQuery.ts`：`data` 与 `dataKey` 一起落地。键不变就不会自己再取，失败之后也是，要重取调 `refetch`；请求在途时它是空操作。
- 分块批量 `hooks/useKunChunkedBatch.ts`：运行中确认弹窗不可被遮罩、ESC 或右上角关闭，「取消」换成「停止剩余」，结束后宿主调列表的 `refresh`。

新容器用这些 hook，不要照抄某个容器里的 `*RequestIdRef` 守卫、`renderFetchRequestId`、`clampRefetchPending`，也不要自建 `IntersectionObserver`（`kun/inv-list-01`）。还没迁的副本记在 `eslint-suppressions.json`，迁走一个删一条。

批量操作的目标只取 `selection.ids`（当前查询下可见且可选的行）。

## 旧载荷与补取

- 后退 / 前进回来时，Next 从客户端的路由缓存里拿出离开前的载荷重新挂载，`initial` 也是旧的。旧内容会误导人的列表（私聊、会话列表、通知）写 `refreshOnRestore`：先显示它，同时在后台重取一次；新进入页面照旧不请求。
- 它按 `initial.items` 的数组引用认出挂载过的载荷，页面下传的数组要原样交进去，不要先 `map` 或复制。
- 私聊不要改成挂载后总重取一遍，也不要改成写后 `router.refresh()`：后者每发一条就重取整页，客户端设的页签标题被冲掉，对方在你离开期间的回复照样看不到。
- 页面开着时别人写进来的内容，靠切回页面时补取：`hooks/useKunRefreshOnVisible.ts` 在页面变为可见、且距挂载或上次满一个最短间隔时调回调，宿主在里面 `refresh({ background: true })`。间隔常量在 `constants/message.ts`（通知页 60 秒，私聊与会话列表 10 秒）。不要自己监听 `visibilitychange` 取数，也不要另加定时器。
- 无限滚动的列表只在 `loadedPage` 为 1 且没有请求在途时刷：后台刷新拿第 1 页换掉整份列表，已经翻出更早的消息时会丢掉历史、视口跳走。
- 没有 DOM 测试层。改这一段或升级 Next 之后在浏览器里冒烟一次：私聊里发一条，站内跳走再后退，看得到；正常进入时没有取消息的请求。

## 失败与焦点（`components/kun/ListError.tsx`）

- 取数失败用 `KunListError` 占住列表的位置，不画成空态。
- 把 加载中 / 失败 / 列表 / 空态 这一段包进 `KunListRegion`：「重试」按下后失败块连同聚焦着的按钮一起卸载，焦点靠这层容器接住，机制在文件的注释里。
- `KunListRegion` 自己不能随这几种状态切换而卸载，不要写成只在某个分支里才渲染它。它只装列表区，筛选器、批量按钮这些排在前面的控件放在外面。
- 漏包时不报错，焦点只是掉回 `body`。`components/__tests__/list-error-region.test.ts` 核对「用了失败块就在列表区里」，但查不出容器随状态卸载或把筛选器包了进去。
- 焦点本身没有 DOM 测试层，改这个组件要在浏览器里冒烟。

## 实体字段归谁持有

- 服务端实体字段（点赞状态与计数等）归持有列表的组件，叶子交互组件受控：例如 `ResourceLikeButton` 的结果经 `updateResourceLocal` 回写列表。不要把这类字段复制进叶子组件的 `useState`（`kun/inv-list-01` 也拦 `isLike` / `likeCount`）。
- 共享写组件只上报结果（`UserFollow` 的 `onChange` 只在成功后调用），要不要 `router.refresh()` 由宿主决定：`/user/[id]` 刷新以更新粉丝数（`ProfileFollow`）；`/[id]` 及其下的宿主不刷新，那里刷新会重跑页面读取器、多计一次浏览量。

## 改状态机本身

`utils/list/kunListMachine.ts` 是纯函数，不 import React，每条规则在 `utils/list/__tests__/` 有对应用例。三个取数 hook 共用的接线在 `hooks/useKunListCore.ts`，只发请求、交应答，不判断哪个应答能落地。容易改错的几条：

- 写后刷新是意图事件：参数取发出时的查询，不是点击时的闭包。
- 越界页的应答照样写入，并转到末页再取。这个转移自带请求，不会停在骨架。
- 前台失败进入 `error`；查询已经变了时清掉旧查询的行。
- 后台请求（删行后的静默补齐、资源批量后的刷新、后退回来后的补取）不切 loading、不清错误、失败什么都不做，也不能顶掉还没落地的前台请求。
- 后台请求在途时有本地写入就作废重发：它的应答可能读在写入之前，落地会把刚写的盖回去。
- 追加的页按 id 去重、本地优先；删行后按 `afterRemove` 退页或补齐。
- 无限滚动每次落地后重新 observe 哨兵，让浏览器按落地后的布局补报一次可见性。
- 请求按序号只发一次，不能靠对象引用判断：React 重放更新队列时会为同一序号算出新的引用。
