---
paths:
  - 'server/viewer/**'
  - 'constants/permission.ts'
  - 'constants/role.ts'
  - 'posts/notice/role.mdx'
  - 'app/**/actions.ts'
  - 'utils/actions/**'
  - 'app/api/**/{service,get}.ts'
  - 'app/api/{galgame,resource,home,tag,company,search,game}/**'
  - 'server/admin/**'
  - 'server/game/**'
  - 'server/galgame/**'
  - 'store/settingStore.ts'
---

# 权限、操作者与请求视角

入口的访问级别写在 `kunRoute` 的 `auth` / `capability`，见 `api-routes.md`；会话怎样解析见 `auth-session.md`。

## 权限判断

- 角色在 `constants/role.ts`，能力与最低角色在 `constants/permission.ts` 的 `KUN_CAPABILITY`，规则只有这一份。服务端执法与客户端的显隐、置灰都调 `can(subject, capability)` 或同文件的属性谓词（`allowedLinkStorages`、`findDisallowedLinkStorage`、`canAssignRole`），不写 `role < 3` 这类比较（`kun/inv-authz-01`），不在组件里另抄一份规则。
- 调整阈值只改表里一行，并同步 `posts/notice/role.mdx` 的总览表（`constants/__tests__/permission-matrix.test.ts` 逐格对照）。
- 拒绝文案留在调用点，表里不放。

## 操作者 `KunActor`

- 需要知道「谁在操作」的服务函数收 `KunActor`，不收 `uid` 加 `role` 两个数字。路由把 `kunRoute` 交给 handler 的 `actor` 原样往下传。
- 它带编译期品牌，只在 `server/auth/session.ts` 的 `resolveKunSiteSession` 构造。不写 `as KunActor`，不展开之后覆写 `role`；测试用 `app/api/utils/__tests__/kunTestActor.ts`，测试之外不导入它（`kun/inv-authz-02`、`kun/inv-authz-03`、`kun/inv-authz-04`）。品牌防的是写错，不是安全边界。
- 属性规则（这份输入对这个操作者是否允许，例如存储 × 分区、可授予的角色）放在前台路由与后台包装共同经过的服务里，不挂在某一个路由上。
- 编辑时只有原样带回的存量才不判，并在行锁下以当前数据再判一次，参考 `app/api/game/resource/storageGate.ts`。

## 请求视角从哪里取

- 视角（会话、作品可见性、列表能不能进共享缓存）只有一个来源：`server/viewer/context.ts` 的 `createViewerContext`，同一个上下文里会话至多校验一次。
- Route Handler 用 `viewerContextFromRequest(req)`（`server/viewer/fromRequest.ts`，按请求对象记忆），取它的 `visibility()` 或 `listView()` 往下传。身份取 `actor`。
- 页面、布局与页面读取器用 `getViewerContext()`（`server/viewer/fromHeaders.ts`），与 `utils/actions/verifyHeaderCookie.ts` 拿到的是同一个上下文，可以混用。
- `app/api/**`、`server/**` 与 Route Handler 不导入 `fromHeaders`、`utils/actions` 的请求 helper 与页面读取器（`kun/inv-viewer-01`）：它们靠 React `cache` 去重，在渲染之外每调一次都会重新校验会话。lint 只认直接的静态导入。
- `server/viewer/__tests__/single-verification.test.ts` 逐路由数校验次数。

## service 收什么

- 收类型化的视角，不收拼好的 `where`，也不收「viewer 加一个要不要走缓存的布尔值」这类松散参数。
- 作品可见性收 `GameVisibility`：`toGameWhere` 给 Prisma，`toSearchVisibility` 给 Meilisearch。
- 带共享缓存的列表收 `ListView`；作品列表不含待审核内容，收不带 `personal` 的 `PublicListView`。三种视角：
  - `shared`：与具体用户无关，可读写共享缓存。缓存键的视角段只由 `toCacheVariant(view)` 从它自己的 `visibility` 算出。
  - `filtered`：带屏蔽标签，按公开基线查询，不进共享缓存（进了键就是每种屏蔽组合各铸一个键）。
  - `personal`：能看到待审核内容的用户，不进共享缓存。
- 视角一律由上下文的 `listView()` 给出，不要手写：类型约束防的是写错，拦不住多带字段的对象，也拦不住构造之后再改数组。
- 给 `GameVisibility` 加字段时，缓存键的视角段与 Meilisearch 投影会编译失败，照提示补上，新字段会自动进键。

## 分级设置与屏蔽标签

- 分级设置 cookie 没有签名，只对有效会话采信，服务端只在 `context.ts` 读它（`kun/inv-viewer-02`）。
- 屏蔽标签只取鉴权结果（库或鉴权缓存，改屏蔽时由 `invalidateUserSession` 失效）。客户端只在 `userStore` 里留一份给界面用，不写进 cookie；不要放回设置 store，也不要让服务端去读客户端带来的副本。
- `store/settingStore.ts` 只持久化分级设置。整页加载的会话写入（`reconcileKunSession`）与 `patchKunUser` 不碰它，只有登出（`endKunClientSession`）重置它：登录态整页加载不写 cookie。

## 私密收藏夹

- 从收藏关系派生、给别人看的信息（收藏夹列表、收藏夹内容、个人主页的收藏计数、发给作品作者的收藏通知）一律经 `server/viewer/contentVisibility.ts` 的 `getFavoriteFolderVisibilityWhere(ownerUid, viewerUid)` 或 `isFavoriteFolderVisibleTo(folder, viewerUid)` 判定，游客传 0。
- 收藏进私密收藏夹不给作者发通知（新建收藏夹默认私密）；取消收藏按链接删通知，不看这一条。
