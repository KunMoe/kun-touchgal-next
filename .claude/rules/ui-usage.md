---
paths:
  - 'components/**/*.tsx'
  - 'app/**/*.tsx'
---

# 界面：调用点用什么、不许怎么写

只写用法。要改这些组件本身，看各条点名的规则。

## 组件边界

- 默认写 Server Component；只有用到 hooks、浏览器 API、Zustand 或交互式组件才加 `'use client'`。
- 控件一律从 `components/ui/` 下同名的模块拿。react-aria 家族只许 `components/ui/` 导入，纯类型也算（`kun/inv-ui-01`）；要它的类型，由对应的模块转出。
- 在服务端渲染的模块（被客户端组件导入的不算）里有三件事不能做，要做就连同 trigger 与子项整段放进一个 `'use client'` 模块。`__tests__/server-graph-heroui.test.ts` 执法：
  - 写函数值的 `as={…}`：过不了 RSC 边界，动态路由上只在被访问时才报错。
  - 导入 Tooltip / Popover / Dropdown 及其 Trigger、`KunUserCardTooltip`：水合会失败。
  - 导入 Tabs、Table、Listbox、Autocomplete、Dropdown、Popover 这几个模块：它们按子元素的类型认子项。
- 不检查子元素的原语（Card、Chip、Alert、Navbar、Avatar、`KunImage` 等）服务端组件可以直接用。

## 按钮与链接

- 按钮用 `KunButton`，浮层触发器（`PopoverTrigger` / `DropdownTrigger`）的直接子元素也是它；链接式按钮用 `KunLinkButton`，整张卡片是链接的用 `KunCardLink`。不写 `as={Link}`。
- 按钮自己发起的请求在途写 `isPending`，不写 `isDisabled`（落成原生禁用，正聚焦的按钮会丢掉焦点）；倒计时、到了边界、没选东西才写 `isDisabled`。按钮里另有进度显示的传 `spinner={null}`。按压只有 `onPress`；`onClick`、`isLoading`、`disabled` 写了编译不过。
- 请求成功后把正聚焦的那块视图整个换掉的，自己移交焦点并调 `kunAnnounce`，在换掉之后的 effect 里做（见 `components/auth/forgot/Forgot.tsx`）。
- 图标按钮（`isIconOnly`）的 `aria-label` 必填，写在按钮上、不写在图标上，包着 Tooltip 也要写。用 `Omit<KunButtonProps, …>` 转发属性时再并回 `KunIconOnlyName`，否则漏写不再报错。
- 指向动态页的站内链接不预取：预取要多打两次源站，点击却没有变快。`Link` 与 `KunLinkButton` 默认不预取，next/link 与 `KunCardLink` 要自己写 `prefetch={false}`。只有 `/doc` 与文章页是静态的，指向它们的保留预取：next/link 与 `KunCardLink` 不写这个属性，`KunLinkButton` 写 `prefetch="auto"`，顶栏与移动菜单看 `constants/top-bar.ts` 的 `isStatic`。开启 Partial Prefetching 时重新评估。
- 用户的头像与名字用 `components/kun/floating-card/` 的 `KunUser` / `KunAvatar`，默认就是真链接。放进整张是链接的卡片时写 `isInsideLink`，并把新卡片加进同目录的 `user-entry-link.test.ts`；不写它时，`description` 里不放可聚焦的元素（带 Tooltip 的 Chip 写在 `KunUser` 旁边）。
- 要点的东西就用按钮。原生静态元素挂点击或按键事件由 jsx-a11y 报错，`eslint-suppressions.json` 的存量只减不增；刻意的写法（`aria-activedescendant` 的选项、父级带角色的子元素）写行内 disable 加理由，不进基线。
- 手写焦点环时，`outline-hidden` 不与 `focus-visible:outline-2` 写在一起：环画不出来（见 `ui-styles.md`）。

## 各用哪一个

- 下拉：`KunSelect` / `KunMultiSelect`（`kun/inv-ui-02`）。选项是 `KunSelectOption<V>` 表，`V` 写准；回调拿到的就是表里的 `value`，不从 `e.target.value` 解码，不写 `as X | undefined` 与空值守卫。至少留一项写 `allowEmpty={false}`。
- 内容图：`KunImage`，不收 `loading` 与 `fallbackSrc`。回落图用 `onError` 换 `src`；确实要懒加载的用原生 `<img loading="lazy">`。作品封面见 `images.md`。
- 弹窗：`Modal` / `Drawer` 关着时不渲染子节点，每次打开都是新的 state，关着时数据可以是 null；关闭的同时可以清数据。提示（Tooltip）的内容里不写弹窗。见 `ui-overlays.md`。
- 点了按钮或悬停之后才挂载的按需加载组件：`kunLazy`，不用 `next/dynamic`。见 `ui-lazy.md`。
- toast 直接调 `toast()`；自定义内容用 `kunToastCustom`，不发 toast 的状态消息用 `kunAnnounce`。见 `ui-toast.md`。
- 动画不逐处判断「减少动态效果」；滚动的 `behavior` 只取 `kunScrollBehavior()`；新增的 `animate-*` 要登记。见 `ui-motion.md`。
- 列表取数：`hooks/` 下的 `useKunPagedList` / `useKunInfiniteList` / `useKunKeyedQuery`，不自己写请求序号守卫与 `IntersectionObserver`（`kun/inv-list-01`）；失败用 `KunListError`，包进 `KunListRegion`。点赞状态与计数这类服务端字段归持有列表的组件，叶子组件受控。见 `client-lists.md`。
- 表单：`<KunForm onSubmit>` 加 `<KunSubmitButton>`，不直接写 `<form>`（`kun/inv-form-01`）；防重复提交靠它，不靠按钮。见 `forms.md`。
- 剧透揭示：`components/kun/SpoilerGate.tsx` 的 `KunSpoilerGate`；正文揭示后才进 DOM，不改成 `hidden` 常驻。
- 用户内容的 HTML：`KunRichText`。见 `rich-text.md`。
- 资源与会社卡片的徽章用 `KunStaticChip`（`kun/inv-ui-04`），简介标签的提示用原生 `title`（`kun/inv-ui-05`）。
- 每页的标题写成 `h1`，页面与嵌套布局不写 `<main>`。见 `pages-and-metadata.md`。
