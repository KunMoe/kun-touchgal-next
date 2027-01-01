---
paths:
  - 'components/game/introduction/{IntroductionTab,Screenshots,ScreenshotManager,Pv,LazyVideoPlayer}.tsx'
  - 'components/edit/create/{GameScreenshots,PublishButton}.tsx'
  - 'components/edit/create/screenshotDraft.ts'
  - 'components/edit/components/{ScreenshotPicker,PvLinkInput}.tsx'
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
  - `addGameScreenshot`：事务之外先把对象写好，事务里 `lockGameRows` → 数张数（上限 `constants/galgame.ts` 的 `GAME_SCREENSHOT_LIMIT`）→ 建行。没提交的对象由 `onRollback` 入删除写出箱。
  - `removeGameScreenshot`：同样先 `lockGameRows`，再单条 `DELETE … RETURNING`，对象随行删除入队、不留宽限期。从简介搬来的存量地址认不出 key，只删行。
  - 两个写入口的取锁顺序都是「game 行 → 截图行 → 出箱行」，与删游戏同向，不要把 game 行锁去掉或挪后。
  - 删游戏时由 `enqueueGameScreenshotDeletions` 在 game 行的 `FOR UPDATE` 之后、删行之前入队（行随级联消失）。
- 两个写入口都经 `recordKunChanges` 报 `{ kind: 'game' }`，由规划器失效详情缓存。截图不进搜索文档，不入搜索出箱。

## 表单与页面

- 建档页（`components/edit/create/GameScreenshots.tsx`）：选好的截图存在 localforage（`screenshotDraft.ts`），游戏建成之后由 `PublishButton.tsx` 逐张传到新游戏名下，传不上去的只提示、不拦跳转。
- `PublishButton.tsx` 从发出建档请求到跳转，全程留在同一个 `try` 里、按钮保持在途：上传截图要几秒，中途解禁按钮，再点一次就是重复建档。截图草稿在发请求之前读好，游戏建成之后到跳转之前不再碰 localforage。
- 已有的游戏在作品页改：「游戏截图」模块的「管理截图」弹窗（`ScreenshotManager.tsx`，`kunLazy` 加载），增删立即生效，与换封面同一种方式。重写页只有一句指路的说明，不放截图表单。
- 建档页添加截图不开裁剪 / 打码弹窗（裁定）：`GameScreenshots.tsx` 直接接 `KunImageUploader`，选好即经 `renderWholeImage` 整张编码加入（见 `cropper.md`）。没有弹窗挡着，上一张没处理完就能再来一张，所以增删排成一条队列、以已写进本地的那一份为基础，张数上限也在队列里数；不要改回以渲染时的列表为基础。选图入口排在截图列表上面：排在下面时每添一行它就被顶下去，鼠标不再停在上面，接着粘贴的没有人收。
- 作品页的管理弹窗仍用 `components/edit/components/ScreenshotPicker.tsx`（封面的裁剪 / 打码弹窗，不限比例）。
- PV 链接是建档与重写表单里的一个输入框（`PvLinkInput.tsx`），随表单提交，进重写的指纹（只在有值时追加，见 `edit-game-form.md`）。

作品页（`components/game/introduction/`）：

- 截图列表的状态由 `components/game/header/Tabs.tsx` 持有，`IntroductionTab` 与 `Screenshots.tsx` 受控。不要挪进简介页签里：它切走即卸载，切回来会退回页面下发的旧列表，刚删掉的截图以裂图出现。
- 没有截图时访客看不到这个模块，有 `galgame.rewrite` 的仍看得到入口；没有 PV 时「PV鉴赏」不出现。
- 截图的 `<ul>` 带 `data-kun-lightbox`：页面级灯箱（`KunAutoImageViewer`）只认领 `kun-prose-compact` 与带这个属性的容器里的图片。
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
- 作品页：点截图开灯箱，左右能翻到另一张；管理弹窗里添加（裁剪、打码各试一次）、删除，关掉弹窗后列表已更新，切到别的页签再切回来仍是新列表。
- PV：点占位即起播；Tab 到占位有焦点环，回车激活后焦点环在播放器上，按空格暂停而页面不滚。
- 重写页：改 PV 链接提交、清空后提交，都生效；只看一眼就提交不报冲突。
- 游客与普通用户看不到「管理截图」，没有截图的游戏看不到这个模块。
