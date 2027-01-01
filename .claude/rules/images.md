---
paths:
  - 'server/image/**'
  - 'server/storage/{imageObjects,gameBanner,gameScreenshot,references}.ts'
  - 'server/storage/__tests__/{imageObjects,gameBanner}.test.ts'
  - 'utils/imageVariant.ts'
  - 'validations/file.ts'
  - 'components/galgame/{Card,CardBanner}.tsx'
  - 'components/user/{favorite,resource}/Card.tsx'
  - 'components/game/header/BannerImage.tsx'
  - 'components/game/resource-detail/GalgameSummaryCard.tsx'
  - 'app/api/edit/{_upload,create}.ts'
  - 'app/api/game/banner/**'
  - 'app/api/game/screenshot/**'
  - 'app/api/user/image/**'
  - 'app/api/user/setting/_upload.ts'
  - 'app/api/user/setting/avatar/**'
  - 'app/api/utils/imageQuota.ts'
  - 'config/image-optimizer.ts'
  - 'next.config.ts'
  - 'migration/backfillGameBannerCard.ts'
---

# 图片：对象、封面版本、解码与优化端点

删除写出箱与桶的配置见 `storage-uploads.md`；封面的裁剪与打码界面见 `cropper.md`；头像送审见 `moderation.md`；公告头图见 `posts.md`；`KunImage` 见 `ui-usage.md`。

## key 与地址

- 图片对象（头像、封面、游戏截图、编辑器图床）的 S3 key 与公开地址只在 `server/storage/imageObjects.ts` 拼。页面上的变体地址（列表的卡片图与小图、灯箱大图、截图格子的小图、个人主页大头像）只经 `utils/imageVariant.ts` 推。
- 版本放在路径段，不要挪进查询串：变体地址按文件名结尾替换得出。
- 给封面加新变体要同时改 `imageObjects.ts` 的 `gameBannerKeysIn` 与 `GAME_BANNER_KEY`，漏了就是没人回收的对象。

## 游戏截图的两份

- 一张截图是同一个随机目录 `patch/{id}/screenshot/{uuid}/` 下的两个对象：点开灯箱看的大图 `screenshot.avif`（长边至多 3840）与页面上截图格子显示的小图 `screenshot-mini.avif`（960×540 以内）。规格在 `app/api/game/screenshot/_upload.ts`，两份都从页面送来的那一张整图缩，不像封面那样收两张。
- `game_screenshot.url` 存大图的公开地址，小图由 `gameScreenshotThumbUrl` 按文件名推。加新变体要同时改 `imageObjects.ts` 的 `gameScreenshotKeysIn` 与 `GAME_SCREENSHOT_KEY`。
- 没有小图的有两种：只存一个对象时期的 `patch/{id}/screenshot/{uuid}.avif`，与从简介搬来的存量（更早的图床目录或外站地址）。`gameScreenshotThumbUrl` 对它们原样返回，格子里直接用那一张；不要改成无条件替换文件名再靠加载失败回落。
- 回收端（`gameScreenshotKeysFromUrl`，返回整组对象）只认配置的图床下、路径严格是本游戏截图大图或那种单个对象的地址；从简介搬来的存量认不出、不回收。
- 删除前的在用判定在 `references.ts` 的截图分支：出箱里的大图、小图都归到指着大图的那一行，同样不看主机。增删的流程见 `game-info-modules.md`。

## 卡片与列表上的封面

- 只用 `components/galgame/CardBanner.tsx` 的 `GalgameCardBanner`，它按 `gameCardBannerSources` 依次回落：卡片图 `banner-card.avif` → 小图 `banner-mini.avif` → 默认图。不各写一份回落。
- 卡片图的尺寸、编码参数与「主图不超过 460×259 就原样用主图」的规则在 `server/image/gameBannerList.ts`，上传与补图共用。
- `GAME_BANNER_CARD_READY` 已是 `true`：生产的存量封面已补齐，之后的上传自带卡片图。换到没补过图的桶时，先改回 `false`，再跑 `migration/backfillGameBannerCard.ts`（默认只预演、可重复跑），预演报「待补 0」之后才改成 `true` 再发布一次。顺序的理由在脚本与 `imageVariant.ts` 的注释里。

## 封面版本（`server/storage/gameBanner.ts`）

- 当前版本只由 `game.banner` 指针裁决。每次写入一个随机版本目录 `patch/{id}/banner/{uuid}/`（`newGameBannerSet`），写进去之后不再改。不要原地覆盖固定 key，也不要靠 Cloudflare purge 让新图生效。
- 建档（`app/api/edit/create.ts`）先从 `game` 的序列取好 id，在事务之外用 `writeGameBannerVersion` 上传，再带着这个 id 与指针一次建行。没提交时由 `kunTx` 选项的 `onRollback` 调 `recycleUncommittedGameBanner` 回收：撞外部 ID 的唯一索引也在上传之后才发现。
- 换封面的入口只有 `POST /api/game/banner`（能力 `banner.edit`），界面只在重写页（见 `edit-game-form.md`）；写入只走 `replaceGameBanner`。事务外写新版本，在 game 行锁（`FOR NO KEY UPDATE`）下换指针、入搜索出箱、报告 `{ kind: 'game' }` 变更，旧版本带宽限期 `IMAGE_VERSION_DELETION_GRACE_MS` 入删除写出箱。
- 宽限期必须不短于 `config/cache.ts` 里内嵌封面地址的缓存 TTL（`imageObjects.test.ts` 核对）。调长那些 TTL 时一起看它。
- 「立即删除旧图」（`discardOld`）不留宽限期，提交后先删源对象、再清 CDN，顺序不要反。旧指针认不出时退回本游戏的固定目录。
- 删游戏与换封面的回收入队只走 `enqueueGameBannerDeletion`。
- 回收端解析指针只认配置的图床前缀，认不出就只留孤儿；删除前的在用判定（`server/storage/references.ts` 的封面分支）不看主机。两边的宽严方向不要对调：认错的代价是删掉在用的图。
- 存量指针是没有版本段的固定目录，下一次替换时自然迁走，不回填。
- 上传的主图封顶 1280×720（`app/api/edit/_upload.ts`）。浏览量靠前的老封面里超过 1280 宽的，2026-12-28 已在生产由一次性脚本缩小，其余存量没有处理。脚本已移出仓库，用法、备份与大图的处理在它的文件头：`git show 8ecdf572:migration/shrinkGameBanner.ts`；它依赖的 `replaceGameBanner` 选项 `expectedPointer` 也已删除，重跑要在那个版本的检出里。

## 解码与编码（`server/image/pipeline.ts`）

- 上传图片只走 `admitImage` → `encodeVariants`。sharp 只许 `server/image/` 导入（`kun/inv-image-01`），服务端自产图片的转码走 `transcode.ts`。
- `admitImage` 依次查空文件、按内容识别的格式（只收 jpeg / png / webp / avif / gif，报 `heif` 的 HEIC 不收）、像素数（`MAX_IMAGE_PIXELS`），产出品牌类型 `AdmittedImage`。`encodeVariants` 只收它，一次调用占一个有界编码槽。
- 规格 `VariantSpec` 的 `maxMB` 必填。规格常量就近写在各入口的 `_upload.ts`。
- 失败一律是带 `billable` 的 `ImageRejection`：准入失败与排队忙不计费，解码失败与编码后超限计费。
- 图床与头像路由先准入，再进 `app/api/utils/imageQuota.ts` 的 `withDailyImageQuota`：不计费的拒绝与抛错退额，计费的不退。头像的 `hasPendingModeration` 与 `preScreenMedia` 排在准入之前。
- 格式闸不要换成进程级的 `sharp.block`：Next 的图片优化器首次运行时会在同一个 sharp 实例上解封 SVG 与 TIFF。
- 不要复用 `.raw()` 中间结果省一次解码：对带 alpha 的图有损。

## 图片优化端点 `/_next/image` 是关着的

- `next.config.ts` 的 `images` 段原样取 `config/image-optimizer.ts` 的 `kunImagesConfig`（只有 `unoptimized: true` 一项），不在旁边另加条目。`next/image` 直接输出原图地址，这个地址一律回 404。
- 不要为了省几 KB 把它打开，也不要改用 `localPatterns` / `remotePatterns` 的名单来限制它：名单关不住，实测与重新打开的前提在 `config/image-optimizer.ts` 的文件头。
- 确实要重新打开时，名单要落在 `url` 参数的原文上，配置层做不到，只能在 proxy 或边缘按原文核对。proxy 对这个地址是否生效没有实测过，先测。同时显式写 `maximumDiskCacheSize`。
- 开关由 `config/__tests__/image-optimizer.test.ts` 钉住；发布链的金丝雀（`scripts/release/smoke.ts`）期望这个地址回 404，回了别的不上线，要一起改。
- 金丝雀不借这个地址查 sharp 的原生扩展：那一项由发布自检逐个加载外部包与 `instrumentation.ts` 启动时的导入覆盖。
