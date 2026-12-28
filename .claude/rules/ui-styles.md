---
paths:
  - 'styles/**'
  - 'components/ui/v2/**'
  - 'components/kun/milkdown/codemirror/theme.ts'
  - 'postcss.config.js'
  - 'package.json'
---

# 样式：Tailwind、主题层、字体与焦点环

动画见 `ui-motion.md`；播放器的样式与正文规则的复位见 `video-player.md`。

## Tailwind 与浏览器下限

- Tailwind v4 只经 `postcss.config.js` 的 `@tailwindcss/postcss` 接入，没有 `tailwind.config.*`，不新增旧版配置。主题写在 `styles/tailwind.css`。
- 支持的浏览器下限在 `package.json` 的 `browserslist`（Chrome / Edge 111、Firefox 128、Safari 16.4），取的是 Tailwind v4 核心功能的最低要求。不要为更老的浏览器调低它，也不在代码里为它们加特性判断：再往下样式本来就不正常。升级 Tailwind 大版本时对照它的兼容性页一起改。它只管语法转换与 CSS 的前缀、回退，不补缺的 API。

## 类名要真的生效

- 写在类名位置上的名字（`className` / `classNames`、以 `CLASS_NAME` 一类结尾的变量、`cn()` 的实参）由 `styles/__tests__/unknown-classes.test.ts` 交给入口逐个求值，Tailwind 不认识的就红：写了等于没写，构建、类型检查与 lint 都不报。改成认识的名字，只有给脚本或样式表当标记用的类才登记进它的名单。冻结的 `components/ui/v2/` 不判。

## 冻结的主题层（`styles/heroui-v2-theme.css`）

- 它给出语义色、`--heroui-*` 变量、`text-tiny` / `rounded-large` 这类 v2 工具类与 `light` / `dark` 变体，是生成一次后冻结的 CSS。不手改其中的值，内容摘要由 `styles/__tests__/heroui-v2-theme.test.ts` 钉住；要改就在别处覆盖。prettier 忽略它。
- 在 `styles/tailwind.css` 里必须排在 `@custom-variant dark` 之前，让项目自己的 `dark` 变体胜出。
- 当小字用不到 4.5:1 的几档颜色，在 `styles/tailwind.css` 里用不分层的 `:root:not(.dark)` / `.dark` 两条规则盖过去。亮色那条不要写成 `:root`：不分层的值会压过冻结层的暗色值。
- 前景与底色的配对由 `styles/__tests__/text-contrast.test.ts` 计算核对。它只算颜色，调用点换了底色要在浏览器里跑 axe。

## 键盘焦点环

- Tailwind 4.3 的 `outline-hidden` 把 `--tw-outline-style` 置成 `none`，而 `outline-2` 的线型取自这个变量：两者落在同一个元素上时宽度与颜色都在，环却画不出来。手写焦点环时不要把它们写在一起。
- `components/ui/v2/` 的表在每个带前缀的 2px 轮廓宽度类后面已经补了同前缀的 `outline-solid`，表驱动的原语自己画得出环。
- `styles/index.css` 里不分层的 `[data-focus-visible='true'] { --tw-outline-style: solid; }` 是全局兜底：不要当成多余的删掉，也不要挪进 `@layer`（压不过 utilities 层的赋值）。它的前提由 `styles/__tests__/heroui-focus-ring.test.ts` 守着，升级 Tailwind 后变红，先判断这条规则还需不需要。
- 判断焦点环看不看得见，要看计算样式的 `outline-style`，只看 `data-focus-visible` 属性会误判。

## 字体

- 站点字体只经继承下发：字体栈是 `styles/tailwind.css` 的 `@theme` 里的 `--font-sans`，等宽字体由 preflight 与 `font-mono` 取 `--font-mono`，CodeMirror 的主题也引用它。
- 不要加回全局的 `* { font-family }`，不带 `!important` 也不行：不分层的规则压得过 preflight 与 `font-mono`，代码块、Markdown 源码面板、提取码与 2FA 密钥都会变成比例字体。确实要改某个第三方组件的字体，就针对那个组件写普通规则。`styles/__tests__/font-family.test.ts` 守着。
