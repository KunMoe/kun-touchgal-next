---
paths:
  - 'components/game/introduction/{IntroductionTab,Screenshots,Pv,LazyVideoPlayer}.tsx'
  - 'components/edit/create/{GameScreenshots,PublishButton}.tsx'
  - 'components/edit/create/screenshotDraft.ts'
  - 'components/edit/rewrite/RewriteGameScreenshots.tsx'
  - 'components/edit/rewrite/screenshotChanges.ts'
  - 'components/edit/components/PvLinkInput.tsx'
  - 'components/kun/image-viewer/AutoImageViewer.tsx'
  - 'app/api/game/screenshot/**'
  - 'app/api/game/_content.ts'
  - 'server/storage/gameScreenshot.ts'
  - 'server/storage/__tests__/gameScreenshot.test.ts'
  - 'constants/video.ts'
  - 'migration/introSections/**'
---

# 作品页「游戏信息」的三个模块：游戏介绍、游戏截图、PV鉴赏

建档与重写的表单见 `edit-game-form.md`；截图对象的 key 与回收见 `images.md`；裁剪弹窗见 `cropper.md`；播放器见 `video-player.md`。

## 数据各在各处

- 三样是三份数据，不是简介里的三个小节：
  - 游戏介绍：`game.introduction`，只有正文的 markdown，仍用简介编辑器写。
  - 游戏截图：`game_screenshot`，一行一张，按 `id` 升序显示（即上传的先后），没有排序列。
  - PV鉴赏：`game.pv_link`，一个作品一条视频文件地址（`validations/edit.ts` 的 `pvLinkSchema`，带主机的 http(s) 地址）。
- 表单与提交链路不再认「## 游戏介绍」「## 游戏截图」「## PV鉴赏」这三个标题，也不拦：写进简介的照普通正文渲染（「游戏截图」标题下的图片仍会被 `remarkKunWrapImage` 收进网格，这是给还没拆的存量留的，存量拆完之后再裁定去留）。
- 页面下发在 `GameIntroduction`（`types/api/game.ts`）的 `screenshots` 与 `pvLink`，由 `app/api/game/_content.ts` 的 `buildGameIntroduction` 取。简介缓存键的版本段是渲染策略版本，加这两个字段时没有动，读缓存时给旧条目补空值；再给它加字段照此办理，或者换键。

## 截图的写入口（`app/api/game/screenshot/route.ts`）

- `POST`（multipart，一次一张）与 `DELETE`，能力是 `galgame.rewrite`，应答都是这个游戏写入之后的全部截图。
- 一次只收一张是有意的：命中 proxy 的写请求被截断在 10 MiB（见 `api-routes.md`），建档请求已经带着封面与原图，装不下截图。
- 写入只经 `server/storage/gameScreenshot.ts`：
  - 一张截图存大图与小图两个对象，行的 `url` 指大图（key 与规格见 `images.md`）。
  - `addGameScreenshot`：事务之外先把两个对象写好（等两个都有了结果，一个没写成就整组回收），事务里 `lockGameRows` → 数张数（上限 `constants/galgame.ts` 的 `GAME_SCREENSHOT_LIMIT`）→ 建行。没提交的对象由 `onRollback` 入删除写出箱。
  - `removeGameScreenshot`：同样先 `lockGameRows`，再单条 `DELETE … RETURNING`，两个对象随行删除入队、不留宽限期。从简介搬来的存量地址认不出 key，只删行。
  - 两个写入口的取锁顺序都是「game 行 → 截图行 → 出箱行」，与删游戏同向，不要把 game 行锁去掉或挪后。
  - 删游戏时由 `enqueueGameScreenshotDeletions` 在 game 行的 `FOR UPDATE` 之后、删行之前入队（行随级联消失）。
- 两个写入口都经 `recordKunChanges` 报 `{ kind: 'game' }`，由规划器失效详情缓存。截图不进搜索文档，不入搜索出箱。

## 表单与页面

- 建档页（`components/edit/create/GameScreenshots.tsx`）：选好的截图存在 localforage（`screenshotDraft.ts`），游戏建成之后由 `PublishButton.tsx` 逐张传到新游戏名下，传不上去的只提示、不拦跳转。
- 对这份草稿的改动（添加、移除、清空）都排在 `screenshotDraft.ts` 的一条队列上，别处经它等：发布用 `settleScreenshotDraft` 取，「清除本地草稿」与建成之后的清理用 `clearScreenshotDraft`。不要绕过队列直接读写：读到的是处理到一半的那几张，清掉之后还在途的几步又把整份写回来，留给下一个游戏。
- `PublishButton.tsx` 从发出建档请求到跳转，全程留在同一个 `try` 里、按钮保持在途：上传截图要几秒，中途解禁按钮，再点一次就是重复建档。发布成了不再解禁，一直在途到离开本页。
- 游戏一建成，本地的草稿（表单存下来的那一份、封面、截图）就作废，排在上传截图之前：传到一半刷新或关页，回到建档页是空表单，不会把已经建成的游戏再发一遍。要传的截图在发请求之前已经取进内存。清不掉只提示，不拦上传与跳转。
- 已有的游戏只在重写页改，作品页只展示、没有管理入口；两个页面的增删都是点「提交」才生效（都是裁定）。
- 重写页的截图区（`components/edit/rewrite/RewriteGameScreenshots.tsx`）：现有截图取页面读库的基线（`GalgameRewriteInitial.screenshots`）。改动（要删的 id、新添的图）只在内存里，由 `RewriteGame.tsx` 持有，没提交的改动与表单一样挂离开提醒；要删的留在原位标出来、可以撤销。
- 重写页提交时先 PUT `/api/edit`，成功之后才由 `screenshotChanges.ts` 的 `applyRewriteScreenshotChanges` 逐个调上面的写入口，改动不在 PUT 的请求体里、不进指纹：
  - 表单没被收下（校验、冲突、外部 ID 重复）时一张都不动，不要把截图挪到 PUT 前面。
  - 先删后加（反过来满员的游戏「删一张、添一张」会撞上限），一次只发一个请求（新图建行的先后就是显示顺序）。
  - 没成的逐条提示、照常跳转，与建档页同一种处理：留在原页的话截图区还按旧基线显示，再提交会把已经成了的重发一遍。
  - 保存成了按钮不再解禁，一直在途到离开本页：跳转期间再点一次，PUT 会被当成重试放行，封面与截图的改动各发两遍。
- 两个页面提交在途期间，封面区与截图区都停用（各组件的 `isLocked`，落到 `KunImageUploader` 的 `isDisabled` 与各按钮的 `isDisabled`）：草稿或改动已经取走去发，这期间再添再删的进不了这一次提交，跳转一走就丢了。
- 建档页与重写页添加截图都不开裁剪 / 打码弹窗（裁定）：直接接 `KunImageUploader`，选好即经 `renderWholeImage` 整张编码加入（见 `cropper.md`）。没有弹窗挡着，上一张没处理完就能再来一张，所以增删排成一条队列、以队列里最新的那一份为基础（建档页是已写进本地的那一份），张数上限也在队列里数；不要改回以渲染时的列表为基础。重写页提交时先等队列走完再取改动。
- 选图入口排在截图列表上面：排在下面时每添一行它就被顶下去，鼠标不再停在上面，接着粘贴的没有人收。
- PV 链接是建档与重写表单里的一个输入框（`PvLinkInput.tsx`），随表单提交，进重写的指纹（只在有值时追加，见 `edit-game-form.md`）。

作品页（`components/game/introduction/`）：

- 截图与 PV 在作品页只展示，直接取页面下发的 `intro.screenshots` 与 `intro.pvLink`；没有截图时「游戏截图」不出现，没有 PV 时「PV鉴赏」不出现，对谁都一样。
- 截图的 `<ul>` 带 `data-kun-lightbox`：页面级灯箱（`KunAutoImageViewer`）只认领 `kun-prose-compact` 与带这个属性的容器里的图片。
- 格子里的 `<img>` 显示小图（`utils/imageVariant.ts` 的 `gameScreenshotThumbUrl`），大图的地址写在它的 `data-kun-lightbox-src`。灯箱对带这个属性的图片取大图、不带尺寸（量到的是小图的，带上就按它封顶），也不按 200 像素的下限筛。重写页的现有截图同样显示小图。
- PV 的点击占位（`Pv.tsx`）与简介里 `::kun-video` 的占位画同一枚播放键，图形取 `constants/video.ts`。那份常量同时是简介渲染产物的一部分，改它要递增 introduction profile 的版本。
- 占位的外壳是带 `role="button"` 的 `div`，不要换成 `<button>` 再整个替换：换上播放器前后必须是同一个元素，焦点才交接得过去（理由在文件头与 `video-player.md`）。
- 作品页上点了才挂载的播放器只有 `LazyVideoPlayer.tsx` 一处 `dynamic()`，简介里的视频与 PV 模块共用。

## 存量简介里的三段

- 存量的三段由一次性脚本搬：`pnpm exec esno migration/introSections/migrate.ts [--apply]`，默认只预演，可重复运行。前提是迁移 0040 已执行、新构建已上线。
- 规则全在纯模块 `migration/introSections/plan.ts`：
  - 开头的「## 游戏介绍」标题行删掉，正文留下；写在别处的同名标题是正文的一部分，留着并在记录里标出。
  - 「## 游戏截图」段里只能有图片，「## PV鉴赏」段里只能有一行 `kun-video`；有一段认不出就整条不动、进记录文件，由人来看。
  - 条目已经有 `pv_link` 时保留已存的，段照删。
  - 删段按原文偏移删，段外逐字节保留，不经 markdown 序列化。
- 参数、记录文件与逐条备份的位置在 `migrate.ts` 的文件头。提交链路不拦这三个标题，之后又出现了就重跑。
- 脚本跑之前，新页面把带着三个标题的简介照原样渲染在「游戏介绍」模块里（模块标题下多一个简介里写的同名标题），截图与 PV 两个模块没有数据、不出现。

## 浏览器冒烟

没有 DOM 测试层。改这几处之后走一遍：

- 建档：加两张截图（点选、拖放、悬停粘贴各一种，都不弹裁剪弹窗，连着粘贴几张一张不少）、填 PV 链接，刷新页面截图草稿还在；提交之后跳到游戏页面，三个模块都在，提交按钮在截图传完之前一直在途。
- 建档的草稿：一次选十几张、没处理完就点发布，游戏页面上一张不少，再回建档页是空的；上传截图途中刷新，回到的建档页也是空的；「清除本地草稿」之后截图一并没了。
- 作品页：格子里请求的是 `game-image-mini.avif`，点截图开灯箱请求的是 `game-image.avif`、按大图的尺寸显示，左右能翻到另一张；管理员也看不到管理入口，没有截图的游戏看不到这个模块。
- PV：点占位即起播；Tab 到占位有焦点环，回车激活后焦点环在播放器上，按空格暂停而页面不滚。
- 重写页：改 PV 链接提交、清空后提交，都生效；只看一眼就提交不报冲突。
- 重写页的截图：添加（点选、拖放、悬停粘贴，都不弹裁剪弹窗，连着粘贴几张一张不少）、移除、删除、撤销都只是记下来，不点提交就离开，游戏页面不变；提交之后按钮在截图处理完之前一直在途，跳到的游戏页面是新列表；表单被拒（外部 ID 与别的游戏重复）时截图一张不动。
- 两个页面：提交在途时封面区与截图区点不动、拖不进、粘贴不进；成功之后到跳转完成，按钮一直在途。
