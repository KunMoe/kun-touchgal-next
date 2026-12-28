---
paths:
  - 'components/kun/form/**'
  - 'utils/kun{Keyboard,SubmitGate,FormErrors,ListInput}.ts'
  - 'components/{auth,login,register,edit}/**'
  - 'components/settings/user/**'
  - 'components/**/*{Form,Modal,Dialog,Input,Setting}*.tsx'
  - 'components/admin/**/*{Edit,Create}*.tsx'
  - 'components/company/SearchCompanies.tsx'
  - 'components/tag/SearchTag.tsx'
  - 'components/game/resource/form/**'
  - 'components/game/resource/publish/PublishResource.tsx'
---

# 表单：提交、校验、回车与列表录入

请求体 schema 的写法见 `api-routes.md`；按钮、输入框与弹窗原语见 `ui-usage.md`；建档与重写的大表单另见 `edit-game-form.md`。

会被原样写回库的表单，基线直接读库，不拿展示用的缓存预填；做法见 `edit-game-form.md` 的「重写页的基线」。

## 提交只有一个入口

- 表单用 `components/kun/form/KunForm.tsx` 的 `<KunForm onSubmit>` 加 `<KunSubmitButton>`，页面上不直接写 `<form>`（`kun/inv-form-01`，`<motion.form>` 与名为 `Form` 的组件也算）。只有 `action` 写成字符串的原生提交（OIDC 同意页的 POST）除外，函数形式的 `action` 不在其列。只包一组字段、不提交的容器用 `<div>`。
- `KunForm` 恒 `preventDefault`、恒 `noValidate`，提交单飞：`onSubmit` 返回的 Promise 结束之前、或传入的 `isPending` 为真时，新的提交直接丢弃。
- `KunSubmitButton` 固定 `type="submit"`，类型上不收 `onPress`，在途显示取自所在表单。
- 处理函数没接住的异常由 `KunForm` 弹固定文案「提交失败, 请稍后重试」并 `reportError`；业务失败仍由处理函数自己的 `kunErrorHandler` 负责。

在途状态放在哪里：

- 请求不在 `onSubmit` 的 Promise 里的，把自己的在途经 `isPending` 传给 `KunForm`：验证码弹窗之后才发请求的（登录、找回密码），用 `useTransition` 的（2FA、会社弹窗）。
- 不想占单飞、也不想让提交按钮转圈的（标签 / 会社的搜索框）让 `onSubmit` 返回 `void`，不要把 async 函数的 Promise 交回去。
- `KunForm` 写在弹窗的 `ModalContent` 里时，弹窗一关它就随内容卸载，自己记的在途也丢了。请求可能比弹窗活得久的（例如两个标签弹窗），在途放在弹窗组件自己的 state 里、经 `isPending` 传入，否则请求没回来时关掉重开就能再提交一次。

## 校验只有两种模式

不设「浏览器原生约束」这第三种。

- 只在服务端校验：直接用 `KunForm`，不引 `useKunZodForm`（会把 zod 带进包）。登录、注册、重置密码、标签与会社弹窗是这一种。登录不接客户端校验是裁定：空着或填错提交照样弹验证码，由服务端回 toast。
- 要客户端 zod 校验：用 `components/kun/form/useKunZodForm.ts`。找回密码、改邮箱（两步共用一个表单实例，`submit` 调两次）、改密码、后台的商品弹窗是这一种。

`useKunZodForm(schema, { inline, defaultValues })` 返回 `{ form, submit, errorOf }`：表单写 `<KunForm onSubmit={submit(处理函数)}>`，输入框上写 `{...errorOf('字段')}`。用它要满足：

- `schema` 是表单自己的投影，例如 `forgotPasswordRequestSchema.pick({ email: true })`，不是整份请求体 schema：请求体里有表单不管的字段（验证码弹窗之后才注入的 captcha）时，填得再对也过不去。
- 带 `refine` 的对象 schema 不能 `pick` / `omit`（zod 会抛错），那样的表单走只在服务端校验。
- `inline` 列出界面上有错误出口的字段，`errorOf` 只收这些名字。错误落在 `inline` 之外时，第一条用 toast 弹出来（`utils/kunFormErrors.ts`）。

别处的 `useForm` 不写 `resolver`，也不导入 `@hookform/resolvers`（`kun/inv-form-03`）。资源发布 / 编辑表单自带 resolver（校验 `toRequest` 之后的请求体，由 `setValue` / `trigger` 驱动），是写明原因的行内豁免。

## 回车

- 按键是不是回车只经 `utils/kunKeyboard.ts` 判定，别处不拿 `'Enter'` 字面量、`keyCode` 与 13 比较（`kun/inv-form-02`）：
  - 文本输入框上的「确认」用 `isKunCommitEnter`。
  - 要分开处理输入法的用 `isKunEnterKey` 加 `isKunImeEnter`。
  - 当按钮用的非按钮元素用 `isKunActivationKey`。
- 输入法选字时按回车确认候选也会触发 `'Enter'` 的 keydown，Safari 只剩 `keyCode` 229 可辨；229 只在「是回车」之后判，理由在 `utils/kunKeyboard.ts` 的文件头。
- `KunForm` 在捕获阶段拦掉本表单输入框上的输入法回车，作为兜底。不要改到冒泡阶段：react-aria 的键盘处理器默认 `stopPropagation`，那里收不到输入框的按键。

## 列表录入

- 别名、官网、母品牌这类字段用 `components/kun/form/KunListInput.tsx`。值受控：加、删、拖动排序都从 `onChange(next)` 出去。回车在这里只表示「加一项」，一律先 `preventDefault` 再判输入法。
- 加一项的规则只有 `utils/kunListInput.ts` 的 `addKunListItem`：规范化后为空不加；与已有项相同不加、保留输入并弹 `duplicateMessage`；加成了才清空输入框。
- `normalize` 按字段传：标签 / 会社的别名与母品牌用 `aliasKey`，游戏别名与官网只去首尾空白。
- 提交时要把还没加进列表的残留输入并进去的表单（两个标签弹窗）自己持有 `draft`，提交时再调一次 `addKunListItem`。
- 后台「排除域名」（`RedirectSetting.tsx`）没有回车语义，仍是自己的一份。

## 改这几处之后的冒烟

规则在 `utils/kun{Keyboard,SubmitGate,FormErrors,ListInput}.ts`，有单测。`KunForm` 与 `KunListInput` 的接线另有不靠 DOM 的测试，但「跨重渲染仍是同一个守卫」「错误出现后输入框变红」要重渲染才看得出，只有浏览器冒烟能证：

- 单字段表单按回车，不整页导航。
- 找回密码空着提交，出内联错误、不弹验证码；登录空着提交照样弹验证码。
- 连按两次回车，只发一个请求。
- 别名框按回车加项，不提交外层表单；重复时保留输入。
- 输入法确认回车（`keyCode` 229）不提交也不加项。无头 Chrome 造得出两种事件形状（`isComposing` 为真、只剩 229）；真 Safari 加中文输入法没有自动化手段，动到 `KunForm` 的按键处理或搜索框时手工核一次。
