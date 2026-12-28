---
paths:
  - 'server/storage/**'
  - 'lib/s3.ts'
  - 'lib/__tests__/s3.test.ts'
  - 'server/cdn/**'
  - 'server/tasks/s3DeletionOutboxTask.ts'
  - 'server/game/resource/**'
  - 'server/content/resource/**'
  - 'server/admin/resource/**'
  - 'server/moderation/{subject,appeal}.ts'
  - 'app/api/upload/**'
  - 'app/api/game/resource/*.ts'
  - 'app/api/admin/resource/**'
  - 'app/api/user/appeal/**'
  - 'validations/{game,appeal}.ts'
  - 'utils/{safeObjectName,kunPutWithProgress,appealPayload,resourceSize}.ts'
  - 'components/game/resource/{form,publish,edit,upload}/**'
  - 'scripts/probeStagedUploadBoundary.ts'
---

# 资源直传、资源链接与对象删除

图片对象与封面版本见 `images.md`；事务与锁见 `transactions-and-locks.md`；资源类型、语言、平台的取值见 `resource-taxonomy.md`。

## 直传：暂存 → 转正

- 上传令牌、暂存对象的核对、转正与转正后的元数据只在 `server/storage/stagedUpload.ts` 里定。它的调用方只有 `/api/upload/init`（签发预签名 PUT，Content-Type 与 Content-Length 都进签名）、`/api/upload/complete` 与 `bindUploadedResource`（`server/game/resource/_helper.ts`）。别处不拼 `patch/tmp/` 的 key，也不解析上传令牌。
- 上传者只决定字节。对象名只取 `utils/safeObjectName.ts` 的 `toSafeObjectName`，返回 `null` 就拒绝；上传界面的预检与展示也调它，读令牌时名字再过一遍。
- 转正只用 `lib/s3.ts` 的 `promoteObject`，它把元数据重写成二进制流加 `attachment`。不要用 `copyObject`：它原样继承源对象的元数据，只给头像留档与审核落地用。
- 复制发生在数据库事务之前，所以绑定成功而没有落库的正式对象要交给删除写出箱：事务外的早退与回滚经 `abandonBoundResourceObjects`；编辑资源在行锁下发现冲突时，在事务内入队后 `return ctx.commitWith(…)`。
- 转正后对正式对象元数据的核对目前只记日志（`upload.promoted_meta_mismatch`、`upload.promoted_meta_check_failed`）。确认生产上没有这两条之后再改成拒绝。

## 资源链接的请求（`validations/game.ts` 的 `resourceLinkSchema`）

发布、编辑与后台编辑三个入口共用，按存储类型分成两种形态。

- 对象存储（`s3`）只收 `id`、`uploadToken`、提取码与解压码。带 `uploadToken` 是换成这一次上传，不带是沿用库里同 `id` 的那一行。
  - 换文件时，地址、对象 key 与大小由服务端取 `bindUploadedResource` 的结果写，大小经 `utils/resourceSize.ts` 的 `formatResourceSize`。
  - 沿用时，这三样连同 `hash` 照行锁下的值原样带过去，不取请求里的任何值。
- 外链（`touchgal` / `user`）收用户填的地址、大小、提取码与解压码。
- `hash` 列只存直传之前的历史对象的校验码（只读展示与后台搜索），不从请求写入，两种形态都没有这个字段。不要把 token 放回 `hash`，也不要按「与库里的值是否相同」判断是不是新上传：这样做过，历史对象存储链接全部编辑失败。
- 各字段的约束在 `resourceLinkFields`，申诉（`validations/appeal.ts`）与送审的限长（`server/moderation/subject.ts`）读同一份。提交的链接转成送审字段只经 `submittedLinkSubject`。
- 申诉能改一条链接的哪些字段只由 `utils/appealPayload.ts` 的 `getAppealEditableLinkFields` 决定，申诉的提交、通过与申诉页都读它；对象存储的链接只能改提取码与解压码。
- 编辑是「删掉旧行、插入新行」整体换行，链接 id 不是稳定身份。

## 外链不许指向本站桶里的对象

- 只有 `storage` 为 `s3` 的行才算对象的引用，那一行被删或换了文件之后，指着它的外链就是死链。判定只在 `app/api/game/resource/storageGate.ts` 的 `pointsAtManagedObject`，两条判据写在它的注释里。
- 发布与编辑经 `linkStorageGateError` 判，快照上一次、行锁下一次；申诉改链接地址时在提交入口直接调。规则之前留下、存储类型与地址都原样带回的行不判。
- 它是提醒，不是安全边界：跳转包装、换一种等价写法都认不出。

## 删除对象

- 删除资源的对象与删除行在同一个事务里：事务里入队删除写出箱（`enqueueResourceLinkDeletions` / `enqueueS3Deletion`），提交后再执行。
- 删除只凭链接行的 `s3_key`。没有 key 的行记 `s3.link_without_key`、对象留在桶里，不从地址或 `hash` 拼 key。写 `storage = 's3'` 的路径必须同时写 `s3_key`。
- 今后新增写 S3 key 的地方，先读 `server/storage/references.ts` 文件头的写入不变量，并在那里补上自己的持有者分支。

### 维护写出箱的消费（`server/storage/s3Outbox.ts` 的 `drainS3DeletionOutbox`）

- 一批里无引用的对象合成一个 `DeleteObjects` 请求，没了结的行都退回逐行处理。跳过、归因与 `attempts` 只在逐行那一处记，不要在合并那一步另记。
- 只合并对存储的请求。删行不要合成一条 `DELETE`：它锁多行的先后不受控，会与业务事务里按 key 升序的入队互锁（`s3Outbox.db.test.ts` 有用例）。
- 先后是「删对象 → 清 CDN → 删出箱行」，不要调换：先清的话，清完到删掉之间的请求会把对象重新缓存。
- 定时任务带 `budgetMs` 连续取批，请求进程里的 kick 只跑一批；有行失败的那一批之后不再取，因为失败的行没有退避时刻。
- `not_before` 是 UTC 墙钟，入队只传毫秒数、由库算时刻；同一 key 重复入队取更早的，立即优先。
- `DeleteObjects` 必须带校验头，SDK 只会发 CRC32，所以在这一条命令上换成 `Content-MD5`（`lib/s3.ts` 的 `deleteFilesFromS3`）。升级 `@aws-sdk/client-s3` 后由 `lib/__tests__/s3.test.ts` 核对真正发出去的请求头。

### 看到这些日志时

- `s3.outbox_batch_fallback` 一直出现而逐行都删得掉：存储不收合并删除，用 `scripts/probeStagedUploadBoundary.ts --write` 的第 6 项核对。
- `cdn.purge_failed`：清 CDN 失败不留出箱行，要去 Cloudflare 面板手动清一次，否则删了的资源凭旧直链还能下载（公开域名给压缩包的缓存约 83 天）。`KUN_CF_CACHE_ZONE_ID` 的 zone 必须包含资源与图床的公开域名。清理按单个地址，带查询串的同一地址是另一份缓存，清不到。

## 表单里的链接草稿（`components/game/resource/form/`）

- 草稿的形状与每个动作的结果只在 `linkDraft.ts`，都是纯函数：换存储类型 `switchStorage`、写回上传 `attachUpload`、移除上传 `discardUpload`、编辑初值 `fromResource`（逐字段取，不展开读模型）、请求体 `toRequest`（唯一的出口）。规则由 `linkDraft.test.ts` 守着。
- 组件只把事件交给这些函数、把结果写回表单，不在回调里自己决定清哪些字段，也不按数组下标 `setValue` 链接的字段。
- 草稿的身份是值里的 `key`。React key 与异步结果的写回（上传完成、取 TouchGal 资源盘的大小）都用它，不用数组下标，也不用 react-hook-form 的 `field.id`（整体替换数组时会重新生成）。
- 校验的是 `toRequest` 的结果（`resolver.ts`），错误路径是请求体的字段名。已有的外链换到对象存储却还没有文件，在请求体里认不出来，由草稿的 `linkView` 补这一条。
- 两个弹窗不经 `handleSubmit`，校验只在上传结束、移除上传、粘贴出提取码、取到资源盘大小这几处触发，提交仍以服务端的应答为准。
- 对象存储链接的「资源链接」与「大小」两格只展示服务端写下的值，不接进表单，写 `isDisabled` 并把底色加深成 `bg-default-300`：只有禁用态时，浅色主题下它比可编辑的格子更白。

### 进行中的上传（`useResourceUploads.ts`）

- 按 `key` 索引，可中止。申请与完成两步走 `kunFetchPost`；往预签名地址的 PUT 走 `utils/kunPutWithProgress.ts`，用 XMLHttpRequest 是因为 fetch 报不了上传进度。两者都不抛异常，每一步之后看 `signal` 判断是否被中止。不要为它再引入请求库。
- PUT 断了由 `kunPutWithRetry` 往同一个地址重传整个文件，最多再试 2 次（隔 1 秒与 4 秒），哪些状态重试在 `kunPutRetryDelay`。次数不要放开：单个文件最大 1 GB，每次都从头传。
- 链接被删、换了存储类型或整组链接被换掉时，由 `ResourceLinksInput.tsx` 的 effect 中止。这个 effect 每次渲染之后核对、不列依赖，不要给它加依赖数组：表单值是原地改写的，`watch('links')` 给的还是同一个数组。
- 表单卸载时全部中止。提交按钮看它的 `uploading`，不另设各链接共用的布尔值。

## 桶与边缘配置（站长维护，换存储或换域名时重做）

- 公开域名对资源文件的路径 `patch/<id>/resource/` 加响应头 `Content-Disposition: attachment` 与 `X-Content-Type-Options: nosniff`，给元数据改不动的存量对象兜底。
- 这两个头不要扩到全部路径：图片在同一个桶、同一个域名下，带上 `attachment` 直接打开就成了下载；存量图片的类型是 `application/octet-stream`，靠浏览器嗅探显示，带 `nosniff` 之后还能不能显示没有核实过。
- 公开域名（不是预签名 PUT 所在的 S3 端点）对 `GET` / `HEAD /patch/tmp/*` 返回 403。
- `patch/tmp/` 前缀配过期规则，不少于 48 小时（上传令牌 24 小时内都可以绑定）。前缀不得匹配 `patch/<id>/resource/` 与 `user/avatar/*/moderation/`。
- 存储是否核验签名里的 Content-Type、是否遵从 `MetadataDirective: REPLACE`，用 `pnpm exec esno scripts/probeStagedUploadBoundary.ts --write` 核查：它写入并删除至多五个探针对象，不碰数据库。
