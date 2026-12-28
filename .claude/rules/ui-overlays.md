---
paths:
  - 'components/ui/overlay/**'
  - 'components/ui/Modal.tsx'
  - 'components/ui/Drawer.tsx'
  - 'components/ui/Select.tsx'
  - 'components/ui/selectValue.ts'
  - 'components/ui/listView.tsx'
  - 'components/ui/Dropdown.tsx'
  - 'components/ui/Popover.tsx'
  - 'components/ui/Tooltip.tsx'
  - 'components/ui/Autocomplete.tsx'
  - 'components/ui/autocompleteKey.ts'
  - 'components/ui/NavbarClient.tsx'
  - 'components/kun/floating-card/KunUserCardTooltip.tsx'
---

# 界面原语：弹窗、下拉与别的浮层

给改这些原语的人看。加新原语与 react-aria 的依赖见 `ui-primitives.md`；进退场的时长与「减少动态效果」见 `ui-motion.md`。

## 弹窗与抽屉（`Modal.tsx`、`Drawer.tsx`）

- 关着时不渲染任何子节点。挂载门在两者共用的根 `KunModalRoot` 上，管的是整棵子树：写在 `<Modal>` 与 `<ModalContent>` 之间的组件随打开挂载，等 `ModalContent` 放完退场才卸载。
- 不要把这道门挪回 `ModalContent` 里：那样 `EditResourceDialog`、`PublishResource`、`RatingModal`、`AppealDialog` 会随页面挂载，作品页的「资源链接」标签页把 null 的 `resource` 交给编辑弹窗，整块落进错误边界。
- 「关着不渲染」由 `components/ui/__tests__/Modal.test.ts` 钉住；「退场之后卸载」没有测试，靠下面冒烟清单里换资源编辑的那一条。

## 退场期间画的是关闭前的内容

- `KunModalRoot` 与 `KunPositionedOverlay`（气泡、下拉、选择框、自动完成）各存一份打开时的 children，关上之后渲染存下的那份。不要改成渲染活的 children：约五十个调用点在关闭的同一次更新里清数据（清选中项、`reset()`、选一项即关），退场动画里会闪一下空内容或旧值。
- `Tooltip.tsx` 没有这样做，现有调用点的提示内容都不随关闭变。

## 定位浮层（`overlay/`）

- 非模态的浮层建在 `KunPositionedOverlay` 与 `KunOverlayTrigger` 上，这两个只给 `components/ui/` 里的各族用。
- 交给 react-aria-components `Popover` 的 ref 每次渲染必须是同一个（`PositionedOverlay.tsx` 里记忆化的那个），否则浮层开着时每重渲染一次就重新定位一次，打开子菜单时父菜单会跳一下。
- 触发器给子元素接属性只有 `KunOverlayTrigger` 一份：子元素是 `KunButton` 时经克隆交给它，按压由它自己处理，写在触发按钮上的 `onPress` 照常触发；别的元素（头像按钮、聊天气泡的 `div`）由它补上按压与 `tabIndex`。
- 自己 portal 出去、弹窗打开时仍要可见可点的（`Tooltip.tsx`），给容器登记 `kunTopLayerProps`（见 `ui-toast.md`）。
- 浮层 portal 到 body，里面的点击仍沿 React 组件树冒泡到触发器外层。`Tooltip.tsx` 自己拦下点击；下拉、气泡与弹窗不拦，放进整张可点的卡片时，由卡片的 `onClick` 用 `currentTarget.contains(target)` 排除（`components/game/resource/Tabs.tsx`）。
- 提示的内容里不写弹窗：鼠标移向弹窗就算离开了提示，弹窗会随提示一起卸载。由提示外面的组件渲染弹窗，打开它的同时收起提示（提示的层级比弹窗高，会盖住弹窗里的按钮），做法见 `components/kun/floating-card/KunUserCardTooltip.tsx`。

## 下拉（`Select.tsx`）

- 造下拉的原语只许 `Select.tsx` 导入，`components/ui/` 里别的模块也一样（`kun/inv-ui-02`）。
- 取值规则是纯函数 `selectValue.ts`，由 `components/ui/__tests__/selectValue.test.ts` 守着。始终受控，拿报上来的键回选项表查，查不到未禁用的项就不回调：
  - 多选里禁用的项、表里没有的存量值维持原样，不因为动了别的项被加上或带走。
  - 留下的按原顺序，新选的按选择先后接在后面；结果没变不回调。
- 运行时只读解构出来的属性，不做 `...rest` 透传；取值相关的在类型上写成 `never`。否则 `<KunSelect {...register('x')} />` 过得了 tsc，会把 `onChange` / `ref` / `name` 交给底下的 hook，绕开按表回查。
- 不收 `disallowEmptySelection`：隐藏的原生 select 被填成空项时不看它，不能清空只靠受控加回查保证。
- 外观属性是白名单 `KunSelectChromeProps`，缺哪个就往里加。选项只能经表给出：集合元素外面包一层组件，react-stately 就认不出来。

## 冒烟：弹窗

- 游客打开作品页的「资源链接」标签页，正常渲染。
- 在这一页打开一个资源的编辑、关上，再打开另一个资源的编辑：后一个弹窗显示的是它自己的值。
- 「关闭两步验证」的弹窗里填几位再点取消：退场动画里输入框不变空。
- 弹窗打开后焦点圈在对话框里，关上之后还给打开前的元素。
- 弹窗打开期间发的 toast 压在弹窗之上。

## 冒烟：下拉、菜单与气泡

- `Select`：
  - 鼠标再点已选项、焦点在已选项上按 Enter、按 Esc：值不变，菜单关闭。多选有选中项时也是一下 Esc 就关，选择不清空。
  - 弹窗里按 Esc 只关菜单，不关弹窗。
  - 禁用项点不动；多选不许为空时，取消最后一项不生效。
  - 鼠标打开（弹窗里打开、先点过别的按钮再打开各一次），按 Esc 或选中一项：焦点回到触发器，不是按下之前的元素。
- 打开子菜单时，父菜单不挪位。
- 作品页页头的「购买」菜单（带链接的菜单项）：
  - 后台的外链重定向开着、关着、域名在排除列表里，各点一项：分别进站内跳转页、在新标签打开、在本页直达。
  - 键盘 Enter 与空格都打得开；菜单关闭后焦点回到「购买」按钮。
  - 刷新后不悬停直接按、悬停一会儿再按、Tab 过去按 Enter：第一下都打得开。
  - 限速到分块没到时按下：按钮先显示在途，分块到了自己打开。
- 整张可点的卡片（通知、私信、资源列表、作品页资源卡）里：点名片的空白处、「点击复制提取码」提示本身、「资源操作」菜单的内边距与置灰的项，都不跳转；点卡片本身照常跳转。
- 气泡的触发按钮聚焦后按回车：只打开一次，焦点落进气泡的对话框；Esc 关闭后焦点回到触发按钮，看得见焦点环。

## 冒烟：顶栏的窄屏菜单（320 宽，开着与不开减少动态效果各一遍）

- 打开后焦点在第一项；Tab 只在菜单与顶栏之间走，进不了被盖住的页面（顶栏所在容器里的其余内容设了 `inert`，toast 除外）。
- 焦点在菜单、开关或菜单空白处按 Esc 都关得掉，焦点回到开关；在顶栏带提示的按钮（搜索、随机一部游戏、主题、消息）上也是一下就关，焦点留在按钮上。
- 在顶栏里打开的头像菜单或弹窗里按 Esc，只关它自己。
- 点链接换页后菜单关上，新页面点得动。

## 冒烟：自动完成的动作模式（`onAction`，设置页「内容控制」的屏蔽标签）

- 聚焦空输入框、按 ↓，都不闪出空浮层；打字后结果到了，列表自己打开。
- ↑↓ 移动高亮，回车屏蔽高亮的那一项；结果还没到时按回车什么也不做。
- 按 Tab 只移走焦点、列表关上，不屏蔽任何一项；Esc 与点外面只关列表，留下输入的字。
- 屏蔽成功后输入清空、列表关上、焦点还在框里；刚屏蔽的标签取消屏蔽后再搜，还能再选中。
- 「正在搜索...」「未找到可添加的相关标签」写在框下面，读屏念得出来；有结果时念出条数。
- 切到别的页签时列表关上。

## 冒烟：只有真设备能验

- 真 iPhone 的 Safari：开菜单、试着滚页面与菜单、点链接、关。react-aria 在 iOS 上锁滚动另走一条路，每个锁滚动的浮层都走它，桌面与触摸模拟验不出。
- Safari 加中文输入法：
  - 编辑器的链接插入与带输入框的弹窗里，结束组字的那一下按键不关浮层（react-spectrum #11025）。
  - 自动完成里选字时按回车不提交、按 Esc 不清空（`isKunImeKey`，Safari 上的按键值是类推的）。
  - 自动完成在输入法下按方向键时，高亮是否也跟着移动。
