---
paths:
  - 'store/**'
  - 'hooks/useKunSession.ts'
  - 'types/api/{session,message}.ts'
  - 'components/kun/top-bar/**'
  - 'components/message/**'
  - 'app/message/**'
  - 'app/api/message/**'
  - 'server/message/**'
  - 'prisma/schema/conversation.prisma'
  - 'components/login/**'
  - 'components/register/**'
  - 'components/settings/user/**'
  - 'components/shop/**'
  - 'components/tag/detail/Container.tsx'
  - 'components/user/StartChatButton.tsx'
  - 'components/edit/create/PublishButton.tsx'
  - 'components/game/resource/Resource.tsx'
  - 'components/game/resource/publish/**'
---

# 客户端状态、会话镜像与未读

服务端的会话签发与解析见 `auth-session.md`；`UserState` 换字段形状时要一起改的两处见 `site-day.md`；列表怎样补取见 `client-lists.md`。

## 状态放在哪里

- 跨组件或要持久化的状态放 `store/` 的 Zustand store（持久化用 `persist`）；页面局部状态与简单表单状态留在组件的 React state。
- 服务端初始数据经 `initial*` props 水合，避免首屏重复请求。
- 对所有访客都一样的站点配置不进 userStore，见 `site-config.md`。

## 会话镜像只有一个写者

镜像指 `store/userStore.ts` 的身份与用户、`store/messageStore.ts` 的未读。

- 写者只有 `store/session.ts`（纯 TS，用例在 `store/__tests__/session.test.ts`），各命令的规则写在它的注释里。原始 store `kunUserStore` / `kunUnreadStore` 只许它导入（`kun/inv-session-01`），组件只用只读的 `useUserStore(selector)` / `useMessageStore(selector)`。
- 身份是三态 `status`：`pending`（这个文档还没判定）→ `guest` / `authenticated`，离开 `pending` 之后不再回去。`status` 不持久化，从 localStorage 读回来的旧用户不算判定过；存储形状与读回时的规整在 `store/userStore.ts`。
- 登入（登录、2FA 第二步、注册）只调 `signInKunSession(user)`：它先清未读，再补取一次。
- 登出只经 `hooks/useKunSession.ts` 的 `useKunSignOut()(reason)`：一次复位 user、未读与分级设置（分级偏好随会话重置），按原因弹文案，带着 `from` 跳登录页。
- 「清除网站数据」（`components/settings/user/Reset.tsx`）是例外：在 `localStorage.clear()` 之前直接调 `endKunClientSession`（清理会把访客状态写进存储，放在后面就写回去了），之后的「跳登录页，3 秒后 reload」不变。
- 设置类写回只调 `patchKunUser({ 改了的字段 })`，参数只写不带展开的行内对象字面量（`kun/inv-session-02`），`uid` / `role` / `moemoepoint` 传了编译不过。身份判定之前与登出之后的改动不落地。

## 镜像里的萌萌点

- 访客自己的操作改了余额，就在成功后用 `patchKunUser` 写回差值 `moemoepointDelta`：签到、改名、发起私聊、发布 Galgame、发布资源、删除自己的资源。发布与删除要成对写，只写一边镜像会越偏越远。
- 由别人触发的（被点赞等）客户端不知道，靠服务端读到的绝对值校正：`applyPointBalanceSnapshot({ uid, moemoepoint, asOf })` 只让 `asOf` 比上次落地的更新的写进去。现在只有商店用（进店时页面下传的与购买应答里的）。

## 顶栏（`components/kun/top-bar/`）

- 显示什么只由 `topBarView.ts` 的 `deriveTopBarView` 从 `status` 与头像菜单块的状态推出，不拿 `initialSession` 与 store 比对：根布局在软导航里不重渲染，它一直是整页加载时的值。
- `User.tsx` 的判定：有首屏会话就调 `reconcileKunSession`；没有就经 `loadKunStoredUid` 取本地记着的用户，没记着的调 `markKunSessionGuest`，记着的去回查，回查不可达调 `keepKunStoredSession`。
- 登入、登出与换号会推进会话代次 `getKunSessionEpoch`。首屏会话、回查结果与补取的未读落地前比一次代次，等待期间变了就丢弃。
- 会话写入不等 `UserDropdown` 懒块（按 uid 门控的请求不被它拖住），两边并行开始。已登录而块没到齐时显示骨架，到齐后铃铛与头像同一帧出现；加载失败就不再等，头像位单独留骨架并重试一次；游客不请求这个块。由 `user-dropdown-lazy.test.ts` 守护。
- 这个块的渲染直接读模块缓存，不改成 Suspense 或 `next/dynamic`（理由在 `User.tsx` 的注释）。
- 顶栏在根布局的 Suspense fallback 里，顶层不调 `useSearchParams`：静态预渲染的整页会退化成客户端渲染。要用它的（`User.tsx` 的登录链接）放进自己的 `Suspense` 子组件；共用的 hook（`useKunSignOut`）在事件处理器里读 `window.location`。

## 未读

- 客户端只接受服务端打了时刻的快照 `UnreadSnapshot`，经 `applyUnreadSnapshot` 只让不早于当前值的落地。时刻 `asOf` 由 `getUnreadMessageStatus` 在查询开始之前取。铃铛的乐观清除 `markNotificationsSeen` 不改时刻。
- 服务端缓存在 `server/message/unread/cache.ts`：写入经比较脚本只让更新的条目写进去，`invalidateUnread` 写带时刻的墓碑，不要改成删键（会让早于失效的旧值写回来，见文件头）。`invalidateUnread` 必须在写入提交之后调。语义由真 Redis 契约 `cache.redis.test.ts` 守护。
- 首屏快照之后靠补取更新，没有定时器也没有推送：`UserMessageBell.tsx` 在切回页面与换页时检查，距上次满 60 秒才调一次 `refreshKunUnread`。换到 `/message` 下的页面不查：那些页面自己带回未读，再查一次会让刚点掉的红点先亮回来再灭。
- 通知的已读由 `components/message/Container.tsx` 发，不在 `MessageNav`：进入页面发一次，之后只在取回的列表里又有未读的行时再发。顺序是先取列表、后标已读，新来的才显示成「新消息」；停在别的页或别的类型时不发，红点留着。
- 在通知页上再点铃铛或「全部消息」时，列表按首屏最新一条的 id 重新挂载。不要去掉这个 `key`：铃铛一点红点就灭，列表不动的话新通知没人看见。
- 私聊页进入时标一次已读，补取到对方的新消息之后再标一次。
- 私聊列表的红点取 `GET /api/message/conversation` 顺带返回的 `unread`（未读查不到时给时刻为 0 的空快照，不拖垮列表）；页面首屏取根布局同一次渲染里已解析的会话快照。不从本页各行的 `unreadCount` 推导。

## 私信在库里的未读

- 事实源只有会话行上两端各自的计数 `user_a_unread_count` / `user_b_unread_count`。逐条消息的 `status` 已 `@ignore` 退役，不要恢复它；要做逐条已读回执另行设计。
- 已读是一条只清零自己那一列的条件更新，不开事务、不加显式锁：它与发送事务的递增在行锁上串行。
- 发送端的插入与递增留在同一个事务里，拆开会留下没有新消息的角标。
- 会话两端升序且不等，只经 `toConversationEnds` 得出；库里由 CHECK `user_conversation_ends_ordered` 兜底。
