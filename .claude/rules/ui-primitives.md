---
paths:
  - 'components/ui/**'
  - 'tools/ui-gallery/**'
  - 'config/react-aria-locales.ts'
  - 'config/__tests__/react-aria-locales.test.ts'
  - 'app/providers.tsx'
  - 'app/__tests__/react-aria-single-copy.test.ts'
  - '__tests__/server-graph-heroui.test.ts'
---

# 界面原语：维护 `components/ui/`

给改原语本身的人看。调用点的用法见 `ui-usage.md`；弹窗、抽屉、下拉、气泡、提示、自动完成与顶栏菜单见 `ui-overlays.md`；类名表的焦点环与主题层见 `ui-styles.md`。每个模块照 v2 的哪些行为、与 v2 差在哪里，写在它自己的文件头。

## 加一个原语

- 一个原语一个模块，以它的名字命名，不设 barrel。
- 行为取 react-aria 的 hook。react-aria-components 的组件只在它的元素层次与缺省行为正合所需时用，不用的理由可以参照 `Modal.tsx`、`Dropdown.tsx` 的文件头。
- 外观经 `v2Slots` 取 `components/ui/v2/` 里现成的表。`*.gen.ts` 是冻结、手工裁过的数据，也是唯一的来源（主题包已删，不重新生成）。变体的属性类型只列调用点传得出的取值：要用新取值时会先编译不过，照表的文件头从 git 历史里裁剪之前的版本抄回取值、槽位与条件。没有现成表的原语直接写类名。
- 属性只收调用点用到的，别的写了就编译不过。取值相关、怕被展开带进来的写成 `never`（`Select.tsx` 的做法：JSX 的展开不做多余属性检查）。
- 用到 hook 的模块写 `'use client'`；只被 `components/ui/` 里的客户端模块导入的辅助模块不写。
- 按子元素类型认子项、或者对 trigger 做 `cloneElement` 的，把模块路径或名字加进 `__tests__/server-graph-heroui.test.ts` 的 `CHILD_TYPED_UI_MODULE` / `OVERLAY_NAMES`。
- 依赖 react-aria 没写进文档的内部行为时，把它钉进契约测试（`components/ui/overlay/__tests__/racContract.test.ts` 的做法），升级时变红。
- 测试放 `components/ui/__tests__/` 的同名文件，用同目录 `markup.ts` 的读法断言服务端标记；交互加进冒烟清单；对照页 `tools/ui-gallery/app/_families/` 按族一页，新原语也加一页。
- 本站对 react-aria 的修正（输入法选字时的回车与 Esc、焦点归还、非交互触发器的 Tab 停靠）只写在这一层，调用点因此不许直接用 react-aria（`kun/inv-ui-01`，例外与理由登记在 `lint/kunInvariants.mjs`）。

## 按钮与链接

- `KunButton` 的在途状态交给 react-aria-components 的 `Button`：不落原生 `disabled`，改写 `aria-disabled` 与 `data-pending`。契约由 `components/ui/__tests__/Button.test.ts` 锁住，升级后变红先判断契约是否还成立，不要放宽断言。
- 在途按钮带着类名表的 `pointer-events-none`，鼠标再点会落到下层的元素上，这是照旧的行为。`type="submit"` 在途时虽换成了 `button`，只有一个文本框的表单按回车仍会隐式提交，防重复提交靠 `KunForm`。
- `KunLinkButton` 与 `KunCardLink` 的属性是可序列化值的白名单（服务端模块也用它们），只加调用点确实用到的。两者与 `Card.tsx` 里没有状态的部分都不带 `'use client'`。
- 图标按钮必填 `aria-label` 靠 `components/ui/buttonClass.ts` 的 `KunIconOnlyName`，`KunLinkButton` 与 `KunSubmitButton` 也并着它。

## 内容图

- `KunImage` 默认可见：冻结表的 img 槽位以 `opacity-0` 起步、等水合之后才显现，它把 `opacity-100` 垫在调用方的 `className` 前面。不要去掉这一层，也不要收 `loading` 与 `fallbackSrc`（理由在 `Image.tsx` 的文件头）。
- 那张表 `components/ui/v2/image.gen.ts` 只许 `Image.tsx` 导入（`kun/inv-ui-03`）。`components/__tests__/ssr-image-visible.test.ts` 是逐个调用点的集成用例。

## react-aria 的依赖

- `react-aria`、`react-aria-components`、`react-stately` 在 `package.json` 里钉精确版本，全仓只装一份：焦点作用域、浮层栈、播报区与 `I18nProvider` 的 context 都是模块级单例，装了两份就各管各的。剩下的 `@react-aria/*` / `@react-stately/*` 只能是转出单包的壳，只在构建时跑的 `@react-aria/optimize-locales-plugin` 除外。
- `app/__tests__/react-aria-single-copy.test.ts` 核对声明、锁文件与解析结果，也核对 `app/providers.tsx` 传了 `locale="zh-CN"`。
- 读屏文案只带 zh-CN 与 en-US，其余 32 种由 `config/react-aria-locales.ts` 在构建时裁掉。不要把 en-US 从名单里拿掉：它是 react-aria 的兜底语言，没有它取文案就抛错。
- 上游挪了字典的位置时构建不报错、只是裁不掉，由 `config/__tests__/react-aria-locales.test.ts` 与构建后的自检（`scripts/release/verify.ts`，在客户端分块里找俄语词「Пропустить」）看着。升级之后译文变了，前一份测试会红，两处一起改。自检不要改成笼统地找俄文：Video.js 自己带着俄语文案。
- `dev:webpack` 不读这组规则，带着全部语言。

## 浏览器冒烟

`components/ui/__tests__/` 只看得到服务端标记，下面几条与 `ui-overlays.md` 的清单只能在浏览器里验：上线前整份走一遍，改到哪个原语之后重走相关的几条。

- Tabs：切走再切回，保活的面板内容还在。
- 表单校验失败时，焦点落到出错的输入框上。
- 禁用的分页条聚焦在格子上，按回车与空格都不翻页。
- 后台资源表点「游戏名」链接只跳转，不选中这一行。
