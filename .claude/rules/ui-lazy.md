---
paths:
  - 'components/kun/lazy/**'
  - 'components/**/Lazy*.tsx'
  - 'components/__tests__/lazy-preload-single-loader.test.ts'
  - 'components/__tests__/admin-modal-lazy-imports.test.ts'
  - 'components/kun/floating-card/**'
  - 'components/game/header/**'
  - 'components/game/resource/Resource.tsx'
  - 'components/game/resource-detail/**'
  - 'components/tag/TagHeader.tsx'
  - 'components/tag/detail/Container.tsx'
  - 'components/company/CompanyHeader.tsx'
  - 'components/company/detail/Container.tsx'
  - 'components/galgame/FilterBar.tsx'
  - 'utils/kunChunkLoad.ts'
  - 'app/error.tsx'
---

# 按需加载：`kunLazy`

管的是交互之后才挂载的组件：点了按钮才出的弹窗、悬停才出的用户卡。不用 `next/dynamic` 与 `React.lazy` 的理由（预热命中也要等约 300ms 的揭示节流；写两处 `import()` 会编出两个入口变体、点击之后再取一次）在 `components/kun/lazy/kunLazy.tsx` 的文件头。

## 声明与预热

- 写成 `kunLazy(() => import('./X').then((module) => module.X), { fallback, failed })`，`import()` 就地写在实参里。
- 预热只调返回组件上的 `preload()`：按钮上展开 `{...kunPreloadIntentProps(LazyX)}`（指针进入与聚焦时预热），别的时机写 `void LazyX.preload()`。不另写一处 `import()`。
- 写着 `kunLazy` 的文件不静态导入被懒加载的模块，否则分块并回入口。
- 几处共用的模块放一个持有者文件（`components/game/resource/edit/LazyEditResourceDialog.tsx`、`components/company/form/LazyCompanyFormModal.tsx`），调用点从那里导入。各写一个 `kunLazy` 就是两份缓存，预热落不到渲染用的那一份上。
- `fallback` 是分块没到时画什么，可以写成 props 的函数，画与真组件同形的占位。它与 `failed` 都被当普通函数调用，里面不用 hook。服务端恒为 `fallback`，等价于 `ssr: false`。

## 分块取不到（`failed`，必填）

- 失败不抛给错误边界：接住它的是路由级的 `app/error.tsx`，一个弹窗的分块没取到会把整页换掉。改由挂着的那个实例画 `failed(props, retry)`；失败只记在实例上，`preload()` 与下一个实例照旧重新取。
- 弹窗写 `failed: kunLazyDialogFailed`（同目录）：报一条 toast 并调 `onClose`，触发按钮再按一次就是重试。整个弹窗、`<Modal>` 里的 `ModalContent`、`ModalContent` 里的正文三种站点都用它。
- props 里没有 `isOpen` 的弹窗站点，它按「挂着就算开着」处理，所以这样的站点必须关闭即卸载，否则退场动画期间画的是只剩标题的空弹窗。
- 不要改成在弹窗里画失败界面再让它自己重试：`/tag`、`/company` 列表页的入口分块里没有 Modal，持有者静态导入它会并进这两页的首屏。
- 用户卡在气泡里画一句失败提示，不出 toast。

## 挂载形态归调用点

`kunLazy` 只管模块怎么加载，接它的时候不动原来的挂载形态：

- `isOpen &&`，关闭即卸载：收藏、评分、反馈、换封面。
- `hasOpened` 闩锁，保留退出动画：标签与会社的创建、编辑、删除六个管理弹窗；用户卡外面的取消关注弹窗（存的是用户名）。
- 写在 `<Modal>` 里随打开挂载：资源的发布与编辑。

反馈弹窗的占位能先打字：占位的 layout effect 清理把输入框的焦点与选区写进父组件的 `draftFocusRef`，真表单挂载时接手（`FeedbackButton.tsx` 与 `FeedbackDialog.tsx`）。两处都不要删，否则焦点会掉到「关闭」钮上，接着敲的字丢失。

弹窗的首次渲染因此挪进了点击事件的同一个任务里：实测点击耗时的中位数收藏 20 → 32ms、评分 16 → 40ms，CPU 降速 6 倍时最高 128ms。都在 200ms 以内。给很重的面板接它之前先量这一项。

## 守卫

`components/__tests__/lazy-preload-single-loader.test.ts` 扫 `app/`、`components/`、`hooks/` 里每一处字面量的 `import()`：

- R1：同一个模块不得既在 `dynamic()` / `lazy()` 的实参里、又在实参外被 `import()`。存量名单（评分分布图，等裁定）只减不增。
- R2：经 `kunLazy` 加载的模块全仓只有那一处 `import()`，并且就地写在实参里（写成 `kunLazy(load)` 扫描认不出）。
- R3：写着 `kunLazy` 的文件不静态导入它懒加载的模块。

## 仍用 `next/dynamic` 的

- 作品页的 tab（`components/game/header/Tabs.tsx`）与高级筛选面板（`components/galgame/FilterBar.tsx`）：共用 loader 加 `startTransition`，各有守护测试。
- 评论区：`ssr: true`，靠 SSR 预加载分块。
- `GameTermEditor`：随角色翻转挂载，`ssr: false` 不能去掉。
- 编辑器、视频播放器、灯箱：没有预热。
- 删除游戏（`components/game/header/Actions.tsx`）与裁剪头像（`components/settings/user/AvatarCrop.tsx`）的弹窗：还没有迁过来，新站点不照抄。

这些站点的分块取不到时整页换成错误卡。`React.lazy` 把失败记在模块级的组件上，Next 给的 `retry` 救不回来，所以 `app/error.tsx` 对 `ChunkLoadError` 的「重试」是刷新整页（`utils/kunChunkLoad.ts` 的 `isKunChunkLoadError`），不要统一回 `retry`。作品页三个 tab 的 loader 另套 `kunRetryChunkLoad`，隔一秒再取一次；`import()` 仍就地写在 `dynamic()` 的实参或共用的 loader 里。

手写的持有者（`components/kun/top-bar/User.tsx` 的 UserDropdown、`UserDropdown.tsx` 的 PointLedger、`BuyButton.tsx` 的 BuyMenu）各带自己的状态，没有并入，新站点不照抄。

## 浏览器冒烟

没有 DOM 测试层，单测只覆盖加载、服务端输出与失败处理的判定表。改 `kunLazy.tsx` 或给新站点接它之后，在生产构建上走一遍：

- 悬停后再点击：不出占位，点击之后不再取脚本。
- 进场动画、焦点进入、Esc / 关闭钮 / 点遮罩、焦点归还都照旧。
- 拦掉分块请求后点击：页面不被错误页替换，弹窗关回去并出一条错误 toast，焦点还在触发按钮上。
- 放开请求后再按一次能打开；闩锁站点只用键盘再按 Enter 也要能打开。
- 反馈弹窗在占位里打字，途中换成真表单：光标位置不变，接着敲的字不丢。已知限制：输入法选字途中换表单，没上屏的那段原样留在框里，交接不了；焦点在占位的按钮上时不交接。
