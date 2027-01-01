---
paths:
  - 'components/kun/milkdown/plugins/components/video/**'
  - 'components/kun/milkdown/plugins/components/__tests__/videoVendorContract.test.ts'
  - 'components/game/introduction/{IntroductionTab,Pv,LazyVideoPlayer}.tsx'
  - 'server/render/remarkKunVideo.ts'
  - 'constants/video.ts'
  - 'store/videoPlayerStore.ts'
  - 'styles/video-player.css'
  - 'styles/prose.css'
  - 'styles/editor.css'
  - 'styles/__tests__/video-player-reset.test.ts'
---

# 视频播放器（简介里的 `::kun-video` 与作品页的「PV鉴赏」）

只有一个组件：`components/kun/milkdown/plugins/components/video/KunVideoPlayer.tsx`，发布页与简介编辑器共用，底下是 Video.js 10（`@videojs/react`）的 Neutral 皮肤。

## 只经包公开的入口定制

- 控件、菜单、出错对话框、快捷键与手势都由包提供。能动的只有：
  - 皮肤根元素上的类名 `kun-video-player`。
  - `styles/video-player.css` 里的 `--media-*` 变量（强调色、字体、键盘焦点环）。
  - 界面语言：不带 loader 的 `createI18n()` 加登记进包里的 zh-CN 语言包。`locale` 写死，不跟 `<html lang>`（`zh-Hans` 没有对应的包，会落回英文）。
  - `usePlayer` / `useContainer` 读状态与容器。
- 不选皮肤内部的元素与类名，它们随版本会变。要增删控件得把皮肤源码搬进仓库，那是另一个量级的决定，不要顺手做。
- `@videojs/react` 钉精确版本，升级是一次有意的改动。前提由 `videoVendorContract.test.ts` 守着：版本钉死、样式表整份分层且不带外部资源、公开变量还认、zh-CN 盖住每条英文短语、包里写着的主机名都登记过。变红时逐条看是哪个前提变了。

## 样式的层叠

- 皮肤的样式整份在 `@layer` 里，而播放器长在正文容器里（简介的 `.kun-prose`、编辑器的 `.milkdown`），那两份正文规则不分层，压得过皮肤。`styles/video-player.css` 的复位表（`all: revert-layer`）把正文规则点名的元素在播放器之内退回去；类名写三遍、不写成 `*` 的理由在那里的注释。
- 给 `styles/prose.css` / `styles/editor.css` 加了新元素的规则，要把那个元素加进复位表（`styles/__tests__/video-player-reset.test.ts` 会报）。
- 皮肤根元素带着 `data-theme="neutral"`，会命中主题层的 `[data-theme]` 规则。背景被皮肤自己盖住，前景色只影响焦点环，所以 `--media-focus-ring-color` 要明写，不要删。

## 发布页：点了才挂载

- 点击占位由 `server/render/remarkKunVideo.ts` 输出，它是渲染产物的一部分：改它要递增 introduction profile 的版本（`server/render/profiles.ts`）。播放键照着皮肤开播前的样子画。
- `IntroductionTab.tsx` 在点击 / 回车 / 空格时把占位换成带 `autoPlay` 的播放器。`autoPlay` 同时表示「由访客的一次操作换上来」：播放器挂上之后从占位的外壳接过焦点（快捷键只在焦点位于播放器之内时生效），焦点已经去了别处就不抢。
- 外壳的 `tabindex` 改成 -1，不要删掉：删掉焦点会落回 body，再接时浏览器当成键盘聚焦、画出焦点环。
- 播放器接手后，外壳的 `cursor` 与 `overflow` 由 `styles/video-player.css` 交还；编辑器节点的外壳也不写 `overflow-hidden`（会把画在外面的焦点环裁掉）。
- 分块取回来之前显示转圈。之后的缓冲、出错、被浏览器拦下的自动播放都由皮肤自己表示，不要再包一层「就绪」状态。
- 「PV鉴赏」模块（`components/game/introduction/Pv.tsx`，数据是 `game.pv_link`）是同一套做法的 React 版：占位的外壳在换上播放器前后是同一个 `div`，点开之后只把 `tabindex` 改成 -1，不要换成另一个元素。播放键的图形两处都取 `constants/video.ts`；作品页上的 `dynamic()` 只在 `LazyVideoPlayer.tsx` 一处。

## 加载、卸载与音量

- 没被点开的播放器（编辑器里的）是 `preload="none"`，不要改回 `metadata`：地址失效时皮肤的出错对话框一打开就取走焦点、把页面滚过去，访客正在打字。
- 卸载时去掉 `src` 再 `load()`，否则在途的下载会读完。判据是元素已不在文档里：开发模式 StrictMode 多跑的那轮清理里元素还在，不能动它。
- 音量与静音跨播放器、跨页面记在 `store/videoPlayerStore.ts`。等播放器的 store 接上媒体再恢复，恢复之前不保存。第一次写入之前沿用 Plyr 留在 `plyr` 键下的那一份。

## 已知的边界

- 右键菜单末尾一项是指向 videojs.org 的版本链接，访客点了才打开；包里没有别的站外请求。
- 编辑器里点过播放器之后，ProseMirror 选中的是整个视频节点，焦点在编辑器上，这时按键是「输入替换选中节点」（没有给节点视图加 `stopEvent`）。
- 播放器的分块约 104 KB gz，点开视频时才取。

## 浏览器冒烟

没有 DOM 测试层。升级 `@videojs/react` 或改上面这几处之后，在 `next dev` 与生产构建上各走一遍：

- 简介页点占位即起播，控件是中文；「PV鉴赏」的占位同样走一遍下面三项。
- 按空格暂停而页面不滚，方向键调音量。
- Tab 到占位有焦点环，回车激活后焦点环在播放器上。
- 刷新后音量与静音沿用。
- 填一个失效的地址：出错对话框是中文，标题没被排成正文的二级标题。
- 右键菜单末尾的链接不是蓝色下划线。
- 切走 tab 或离开页面后，视频请求被中止。
- 编辑器的「编辑预览」打开时不发视频请求、焦点不被拿走，点播放能播。
- 暗色主题、触屏、全屏各看一眼。
