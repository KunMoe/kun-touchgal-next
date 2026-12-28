---
paths:
  - 'components/kun/auth/**'
  - 'components/kun/verification-code/**'
  - 'public/cap/**'
  - 'app/api/auth/captcha/**'
  - 'app/api/utils/verifyKunCaptcha.ts'
  - 'constants/captcha.ts'
  - 'validations/captcha.ts'
---

# 人机验证（Cap，工作量证明）

界面由本站自己画，厂商的 `cap-widget` 只当看不见的求解引擎。

## 界面与引擎的分工

- 界面在 `components/kun/auth/CaptchaModal.tsx`（light DOM 的 `KunButton`）。引擎经 `components/kun/auth/useKunCap.ts` 走厂商公开的 programmatic 入口 `new Cap({ apiEndpoint })`；只能取模块的 `default`，类型声明里的具名导出 `Cap` 在运行时是 `undefined`。
- 宿主是厂商自己挂到 `<html>` 下、`display: none` 的 `<cap-widget>`。不要把 `<cap-widget>` 渲染进页面，也不要给它的压缩产物打补丁或去改它的 shadow DOM：可交互元素一旦落在厂商的 shadow root 里，弹窗的 FocusScope 就 Tab 不到它，纯键盘用户过不了验证。

## 会话随弹窗开合

- `useKunCap` 要在常驻挂载的组件里调用，不放进弹窗内容的子组件。每打开一次开一段会话（同文件的 `startKunCapSession`，建一个实例），关闭时同步销毁并 `widget.remove()`。
- 关闭之后不得再收到 `onSuccess`：调用方把「关闭」当成取消，上传那里关闭还会丢掉已选的文件。由 `components/kun/auth/__tests__/useKunCap.test.ts` 用假的 `Cap` 守着。

## 弹窗里的按钮

- 打开时把焦点放到按钮上：`KunButton` 不收 `autoFocus`，用 ref 调 `focus()`。
- 不可点时只标 `aria-disabled`，不用 `isDisabled` / `isPending`，也不用 `pointer-events-none`。`isDisabled` 落成原生 `disabled`；`isPending` 带着 `pointer-events-none`，鼠标点击会落到弹窗上；都会把焦点从按钮挪走。

## 服务端

- `/api/auth/captcha/challenge` 与 `/api/auth/captcha/redeem` 的应答遵循 Cap 协议，是「返回字符串即业务错误」的例外：challenge 回 `{ challenge, token, expires }`，redeem 回 `{ success, token, expires }`，失败时回 `{ success: false, error }`。
- `capjs-core` 要留在 `next.config.ts` 的 `serverExternalPackages` 里。

## 升级 `cap-widget`

它钉精确版本：源码写死了要哪一版 `@cap.js/wasm`，那份 wasm 自托管在 `public/cap/`，对不上时不报错、只是静默变慢。步骤：

1. 改版本号。
2. 跑 `components/kun/auth/__tests__/capVendorContract.test.ts`，它核对两边的版本；变红时按它的注释处理。
3. 浏览器冒烟，`next dev` 与生产构建各一次（默认导出的互操作只有真实打包能验证）：
   - 五个入口能解题：登录、注册发码、找回密码、换绑邮箱发码、创作者上传资源。
   - 弹窗打开时页面上恰有一个 `display: none` 的 `<cap-widget>`，关闭后为零。
   - 解题途中关闭，不再发出后续请求。
