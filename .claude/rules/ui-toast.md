---
paths:
  - 'components/kun/toast/**'
  - 'components/kun/Sooner.tsx'
  - 'components/kun/KunSoonerToast.tsx'
  - 'components/kun/image-viewer/ImageLightbox.tsx'
  - 'components/ui/Tooltip.tsx'
  - 'app/layout.tsx'
---

# toast 与读屏播报

## 调用点

- 发 toast 直接 `import toast from 'react-hot-toast'` 再调用，不用另外管读屏。
- 自定义内容的 toast 只经 `kunToastCustom(render, { announce, ...options })`（`components/kun/toast/announcement.ts`），不裸调 `toast.custom`（`kun/inv-toast-02`）：渲染函数里读不出文字，要播报的话由 `announce` 给。
- 不发 toast 的状态消息（例如整块换掉的结果面板）用同文件的 `kunAnnounce(message, politeness)`。
- 某一条 toast 不要播报，经 `ariaProps` 写 `aria-live: 'off'`；要打断当前朗读写 `'assertive'`。
- 同一个 `id` 再调用一次（loading 换成 success）会再播一次；量高度、暂停、关闭不会重播。

## 投递点只有一个

- 渲染器只有 `app/layout.tsx` 里那个 `KunToaster`，不要另起 `Toaster` / `ToastBar` / `useToaster`（`kun/inv-toast-01`）：同一条会显示两次，弹窗打开期间也不再播报。
- `KunToaster` 做三件事，改它时都要留着：
  - 外层展开 `kunTopLayerProps`：弹窗打开时会把外面的 DOM 设成 `inert`，带这个标记的不受影响，点 toast 也不算点了弹窗外面。
  - 视觉层 `ToastBar` 静音（`aria-live="off"`），否则一条念两遍。
  - 每次 `toast()` 调用经 `@react-aria/live-announcer` 播报一次，按 `id` 与 `createdAt` 去重，按调用的先后播（store 里新的排在前面，要倒着走）。
- `@react-aria/live-announcer` 是直接依赖，但只是转出 `react-aria` 内部那份播报器的壳，所以与 react-aria 组件自己的播报落在同一个播报区。它解析到的 `react-aria` 必须与根目录的是同一份（`app/__tests__/react-aria-single-copy.test.ts`，见 `ui-primitives.md`）。

## 叠在弹窗之上的浮层

- 不是 react-aria 渲染、又要叠在弹窗之上的浮层，用 `components/kun/toast/topLayer.ts` 的 `kunTopLayerProps` 登记，不另写属性名。灯箱的 `portal.container` 与 `components/ui/Tooltip.tsx` 的容器就是这样接的。
- 没有 DOM 测试层：改了投递点或登记之后，走一遍 `ui-overlays.md` 里「弹窗打开期间发的 toast 压在弹窗之上」那一条。
