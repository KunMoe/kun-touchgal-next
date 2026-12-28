---
paths:
  - 'app/providers.tsx'
  - 'styles/tailwind.css'
  - 'styles/overlay.css'
  - 'styles/overlay-surface.css'
  - 'styles/__tests__/reduced-motion-animations.test.ts'
  - 'utils/kunMotion.ts'
  - 'hooks/useKunReducedMotion.ts'
  - 'hooks/useConfetti.ts'
  - 'motion/**'
  - 'components/home/carousel/**'
  - 'components/kun/KunSoonerToast.tsx'
  - 'components/kun/auth/CaptchaModal.tsx'
  - 'components/ui/NavbarClient.tsx'
  - 'components/ui/Dropdown.tsx'
  - 'components/ui/scrollWithin.ts'
---

# 动画与「减少动态效果」

访客开着 `prefers-reduced-motion: reduce` 时该停的动画，按通道各有一个全站入口。调用点不逐处补判断。

## framer-motion

- 入口是 `app/providers.tsx` 的 `<MotionConfig reducedMotion="user">`：位移、缩放、旋转直接到终态，透明度照常过渡；拖拽松手之后的回弹它管不到。新写的 `motion` / `m` 组件不用自己判断，也不用 `useReducedMotion`。
- 动画的位置属性写 `x` / `y` / `scale` / `rotate`，不写字面的 `transform` 字符串（它管不到）。不用 `skipAnimations`（连透明度一起关）。
- 根布局的客户端模块里只许导入 framer 的 `MotionConfig`，不导入别的；动画特性由用它的组件自己懒加载（`components/home/carousel/__tests__/motion-lazy-features.test.ts`）。

## CSS 动画

- 入口是 `styles/tailwind.css` 里不分层的 reduce 覆盖块，把装饰性的 `--animate-*` 置为 `none`。不要把它挪进 `@layer`：不分层才压得过主题变量。
- 新增一个 `animate-*`，要么进这个块，要么进 `styles/__tests__/reduced-motion-animations.test.ts` 的白名单并写理由。加载指示（`spin` 与两个 `spinner-*`）刻意不停。
- 冻结主题层 `styles/heroui-v2-theme.css` 的动画变量是 `inline` 登记的，工具类直接内联值，要先在 `styles/tailwind.css` 自己的 `@theme` 里照抄重新声明才盖得住（`--animate-shimmer` 就是这样）。
- 不写方括号任意值的 animate 类。新代码不必再写 `motion-reduce:animate-none`。
- Tailwind 的源检测连 `lint/` 与测试文件也扫：那里写出站点没用到的类名，会多生成 CSS 规则。
- 浮层的进退场不走这个块，在 `styles/overlay.css`（弹窗、抽屉、提示）与 `styles/overlay-surface.css`（气泡、下拉、选择框、自动完成）里各自把时长压到接近 0。不写 `animation: none`：卸载等的是动画结束。

## JS 里读偏好

- 只经 `utils/kunMotion.ts`，查询文本 `prefers-reduced-motion` 不写在别处（`kun/inv-motion-02`）。
- `kunPrefersReducedMotion()` 在事件处理里现读。服务端也会渲染的组件不在渲染期间读它，否则水合对不上；只在客户端挂载的不受限。
- 渲染结果或 effect 要跟着偏好变的，用 `hooks/useKunReducedMotion.ts` 的 `useKunPrefersReducedMotion()`。水合那一次它按「不减少」算，所以只拿它决定水合之后才起作用的东西，不拿它决定首屏的结构与样式。
- `scrollTo` / `scrollBy` / `scrollIntoView` 的 `behavior` 只取 `kunScrollBehavior()`（`kun/inv-motion-01`）。站点不设 CSS 的 `scroll-behavior`：设了之后偏好开着时也会平滑滚动。

## 首页轮播（`components/home/carousel/KunCarousel.tsx`）

- 三种情况不自动翻页：鼠标悬停；键盘焦点在轮播里（按 `:focus-visible` 认，鼠标点圆点得到的不算；聚焦时翻页会把正聚焦的幻灯片卸掉）；页面不可见。偏好开着时只由人来翻。
- `onBlur` 里的 `document.hasFocus()` 判断不要删：窗口失去焦点时浏览器也发 blur，算成离开的话，轮播会接着翻页、卸掉聚焦的幻灯片，此后也不再自动翻页。
- 裁定：不加「暂停 / 继续」按钮；左右箭头在触屏上隐藏（`pointer-coarse:hidden`，Tailwind 没有 `touch:` 变体），平时在悬停或键盘焦点在轮播里时显示。
- 手机版卡片带 `sm:hidden`，不靠 `overflow-hidden` 裁掉，否则桌面端 Tab 会停在看不见的链接上。
- 区域、幻灯片分组与 `aria-live` 的标记由同目录的 `carousel-a11y.test.ts` 钉住。
- 已知限制：键盘焦点在幻灯片里时用拖拽或触屏滑动翻页，React 收不到 blur，轮播会停到焦点下一次进出轮播为止。

## 不在这套入口里的

- `transition-*` 的过渡（v2 类名表自带 `motion-reduce:transition-none` 的除外；`components/ui/Pagination.tsx` 的游标滑动与放大照播）。
- 加载指示。
- 第三方组件自己的动画（灯箱、视频播放器、顶部进度条），没有逐个核对。

## 浏览器冒烟

没有 DOM 测试层。改了上面任何一个入口或轮播之后，开着偏好（`emulateMedia({ reducedMotion: 'reduce' })`）与不开各走一遍。

开着偏好：

- 骨架屏与有未读时的铃铛不动；加载指示照转。
- 弹窗与顶栏的移动端菜单直接出现与消失。
- `/apply/success` 不撒花。
- 轮播 11 秒内不自己翻页，手动翻页不滑动。
- 回到顶部与文档目录一步到位。

不开偏好：

- 上面这些动画都还在。
- 键盘 Tab 进轮播后 11 秒内不翻页、箭头可见；Tab 出去之后恢复自动翻页。
- 焦点在幻灯片的链接上时切到别的窗口，十几秒后回来：没有翻页，焦点还在那个链接上。

页面开着的时候切换偏好：自动翻页当场停下 / 恢复。
