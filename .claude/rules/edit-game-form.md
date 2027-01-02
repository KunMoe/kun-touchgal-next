---
paths:
  - 'app/api/edit/**'
  - 'app/edit/**'
  - 'components/edit/**'
  - 'store/{editStore,rewriteStore}.ts'
  - 'hooks/useKunBeforeUnload.ts'
  - 'utils/normalizeExternalId.ts'
  - 'types/api/edit.ts'
  - 'validations/edit.ts'
---

# Galgame 的建档与重写表单

简介编辑器见 `intro-editor.md`，封面编辑见 `cropper.md`，游戏截图与 PV 链接见 `game-info-modules.md`，外部来源的适配器与导入优先级见 `integrations.md`，标签 / 会社的名字怎样解析见 `terms.md`。

## 重写页的基线

- 会被原样写回数据库的表单，基线必须是权威数据，提交的必须是显式意图。重写页 `/edit/rewrite/[uniqueId]` 自己经 `getGalgameForRewrite`（`app/api/edit/rewriteData.ts`）读库，`force-dynamic`、不经 Redis。详情页的共享读缓存只用于展示，不要拿它或任何跨页面的全局 store 给写表单预填。
- 表单 store 是用这份基线初始化的页内实例（`store/rewriteStore.ts` 的 `createRewriteFormStore(initial)`），基线指纹与现存标签跟表单存在同一个实例里。
- 两个编辑器只在初始化时读一次介绍原文，store 必须在首帧就带着它，不能挂载之后再用 effect 灌值。
- 表单与上次保存的那一份不同（`isRewriteFormChanged`，按内容比）或有还没提交的新封面、截图改动期间，由 `hooks/useKunBeforeUnload.ts` 挂 `beforeunload` 提醒，提交成功或改回原样就摘掉。它拦不住站内的软导航，这一点是接受的。

## 表单 store 的写接口

- 建档与重写的 store 改字段只有 `update` 一个接口（`components/edit/types.ts` 的 `KunFormUpdate`）：传要改的字段，或传由最新状态算出要改字段的函数。没有整对象写入和读快照的方法；建档 store 另有清草稿用的 `resetData`。
- `await` 之后要写表单一律用函数式 `update((prev) => …)`，不要展开点击时刻的 `data`。

## 外部数据源抓取的并入

- 抓取结果经 `components/edit/form/merge.ts` 的纯函数并入：`mergeVndbFetch(prev, requestedId, result)` 一类以响应到达时的状态为准，表单当前的 ID 已不是发起请求的那个就返回 `null`。组件用 `applyFetchMerge` 写入，据返回值决定是否提示成功。
- 晚到的旧应答用 `tokenRef` 丢弃。
- 预览与「重复条目」存成 `{ forId, data }`，渲染时用 `fetchedForCurrentId` 比对，不写「ID 一变就清空」的 effect（抓取成功后回写规范化的 ID 本身就是一次 ID 变化）。
- 抓取前的阻断式查重只带这一路的外部 ID（`buildDuplicateCheckQuery`），标题不参与：同一部作品的不同版本允许同名。

## 提交值与指纹（`app/api/edit/_editFields.ts`）

- 提交值怎样变成库里的值、指纹怎么算，重写一侧只有这一份实现，读基线与提交共用。建档共用其中外部 ID 的入库规范化；建档的名称与介绍去空白在 Zod，别名去重在路由。
- 外部 ID 的写法规范化（去空白、VNDB 小写、DLsite 大写）共用 `utils/normalizeExternalId.ts`：表单的抓取与查重、`/api/edit` 的预检与入库都经它。`/api/edit/duplicate` 与 VNDB 抓取路由仍各自转大小写。
- 重写提交带 `baseFingerprint`：读基线时名称、介绍、分级、发售日期、五个外部 ID、别名与官方购买链接的指纹。标签差量可交换，不进指纹。
- 官方购买链接只在有值时追加在指纹数组的末尾，不要改成无条件追加：没有它的行指纹会变，跨着发布开着的重写页会被判成冲突，而表单不持久化，判冲突就是丢稿。
- PV 链接是再后来加的，同样只在有值时追加，包成 `{ pvLink }` 对象以便与前面可有可无的官方链接分得开。再加可选字段照此办理。新封面与截图的改动不在 PUT 的请求体里、不进指纹，提交时排在 PUT 成功之后另发（见下面「重写页的封面」与 `game-info-modules.md`）。
- 请求体里 `officialLink`、`pvLink` 与 `released` 缺省即不动，不能当成清空。

## 重写页的封面

- 已有的游戏只在重写页换封面，作品页只展示、没有入口（裁定）。封面区是 `components/edit/rewrite/RewriteGameBanner.tsx`，现在的封面取页面读库的基线（`GalgameRewriteInitial.banner`）。
- 换封面是另一项能力 `banner.edit`：页面按会话算出 `canEditBanner` 交给表单，没有它就不出封面区。
- 与截图同一种处理，点「提交」才生效：
  - 裁剪好的新封面（连同「立即删除旧封面」的勾选）只在内存里，由 `RewriteGame.tsx` 持有，没提交期间与表单一样挂离开提醒；现在的封面留在原位标出来，新封面可以移除。
  - 提交时 PUT `/api/edit` 成功之后，才由 `bannerChange.ts` 的 `applyRewriteBannerChange` 发给 `POST /api/game/banner`，排在截图的改动前面。表单没被收下时封面不动，不要挪到 PUT 前面。
  - 没换成只提示、照常跳转：PUT 改过字段之后表单带着的基线指纹已经过期，留在原页再改再提交会被判成冲突。
  - 提交在途期间封面区停用，保存成了按钮不再解禁（与截图同一条，见 `game-info-modules.md`）。
- 浏览器冒烟：选图裁剪后新旧两张并排，不点提交就离开，游戏页面不变；移除后恢复原样；提交之后跳到的游戏页面是新封面；表单被拒（外部 ID 与别的游戏重复）时封面不动；作品页对管理员也没有「更改图片」。

## 写入（`updateGalgame`）

- 在一个事务里先锁 game 行、再读当前值，别名替换与 game 字段在这同一个事务里，锁序是「game 行 → game_alias」。
- 这里锁 game 行用 `FOR UPDATE`，不用内容命令那种 `FOR NO KEY UPDATE`：外部 ID 是唯一索引列，先拿较弱的锁再升级会与夹在中间的子表插入互等（理由在 `app/api/edit/update.ts` 的注释，`update.db.test.ts` 守护）。
- 当前指纹既不等于 `baseFingerprint`、也不等于本次提交的规范化结果时 `ctx.fail`（期间被改过）。文案要提醒先复制修改再刷新，因为刷新会丢掉表单。等于本次提交的是重试，放行。

## 标签按 id 的差量提交

- `PUT /api/edit` 的标签是 `removeTagIds`（现存标签里要移除的）加 `addTagNames`（要新增的名字），空差量就是不动。不要让任何调用方回传「现存标签的名字全集」：那份名单一旦陈旧或经文本往返，提交就会复活已删的标签、回滚改名、拆碎带逗号的名字。
- `POST /api/edit` 的 `tag` 仍是名字列表，服务端当作只新增的差量。
- 写入只走 `app/api/edit/batchTag.ts` 的 `applyManualTagChange(tx, gameId, change, uid)`。`saveManualTagChange` 是自己开事务的薄包装，带 `retry: 2`：它排在 game 主事务提交之后，事务体的读写都走 `tx`，可以整段重放。

`applyManualTagChange` 里这三条不要改：

- 新增的名字先按 `name` 精确匹配，未命中再按 `alias` 解析。
- 删除集是「`removeTagIds` ∩ 现有关联 − 解析命中集」。
- 第一条取锁语句对「解析命中 ∪ 删除集」按 id 升序 `FOR NO KEY UPDATE`；新建的词条按名排序后一条 `createAndCount(rows, { onConflict: 'skip' })`，不进锁集。

## 外部来源的标签与会社

- 走 `ensureTagsWithSources` / `ensureCompanies`，只增量关联。
- 入库函数 `processSubmittedExternalData` 在全部写入之后自己入搜索写出箱（失败只记日志、不上抛）。调用方在它返回之后只调 `kickSearchOutboxDrain()`，不为它的写入另补入队：排在写入之前的那一行可能被 drain 恰在中间消费掉，之后写入的标签要等每日对账才进索引。
