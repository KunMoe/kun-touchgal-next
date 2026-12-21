// 回车与激活键的判定只在这里 (T63); 别处不拿按键事件的 key 与 'Enter' 字面量比较
// (lint 的 kun/inv-form-02 执法)。
//
// 输入法选字时按回车确认候选, 同样会触发 key 为 'Enter' 的 keydown, 不加守卫就会把没输完的
// 内容发出去 / 加成别名 / 拿去搜索。两个条件缺一不可: 多数浏览器的确认回车 isComposing 为 true;
// Safari 先送达 compositionend, 轮到 keydown 时 isComposing 已复位, 只剩 keyCode 229 可辨。
// 229 只在认出是哪个键 (回车、Esc) 之后判: 安卓虚拟键盘的普通按键 keyCode 也是 229 (key 为
// Unidentified)。Input (components/ui/Input) / react-aria 不会代为过滤

interface KunKeyEvent {
  key: string
}

interface KunTextKeyEvent extends KunKeyEvent {
  keyCode: number
  nativeEvent: { isComposing: boolean }
}

// 只认按键本身。文本输入框上的回车用下面两个: 这一个不看输入法
export const isKunEnterKey = (event: KunKeyEvent) => event.key === 'Enter'

// 输入法正在处理的那一下按键 (先认出是哪个键再问它: 安卓虚拟键盘的普通按键 keyCode 也是 229)
export const isKunImeKey = (event: KunTextKeyEvent) =>
  event.nativeEvent.isComposing || event.keyCode === 229

// 输入法确认候选的那一下回车
export const isKunImeEnter = (event: KunTextKeyEvent) =>
  isKunEnterKey(event) && isKunImeKey(event)

// 用户真的想「确认」的回车: 是回车, 且不是在选字
export const isKunCommitEnter = (event: KunTextKeyEvent) =>
  isKunEnterKey(event) && !isKunImeEnter(event)

// 自己当按钮用的非按钮元素 (role=button 的 label / div) 的激活键
export const isKunActivationKey = (event: KunKeyEvent) =>
  isKunEnterKey(event) || event.key === ' '

type KunShortcutEvent = Pick<
  KeyboardEvent,
  'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'target'
>

const FORM_FIELD_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

// 焦点在这些角色上时按键归控件自己用 (菜单与选项的键入查找、滑块、自绘的输入框)
const KEY_CONSUMING_ROLES = new Set([
  'searchbox',
  'slider',
  'spinbutton',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'textbox'
])

const isKeyConsumingTarget = (target: EventTarget | null) => {
  // 事件也可能落在 document 上, 它没有 tagName 与 getAttribute
  const element = target as Partial<HTMLElement> | null
  return (
    FORM_FIELD_TAGS.has(element?.tagName ?? '') ||
    KEY_CONSUMING_ROLES.has(element?.getAttribute?.('role') ?? '') ||
    element?.isContentEditable === true
  )
}

// 全站的 Ctrl+K (去搜索页)。按物理键位认, 与键盘布局、大小写锁定无关; 多按了别的修饰键不算。
// 焦点在输入框、编辑器里时不算: 那里的 Ctrl+K 是插入链接
export const isKunSearchShortcut = (event: KunShortcutEvent) =>
  event.code === 'KeyK' &&
  event.ctrlKey &&
  !event.metaKey &&
  !event.shiftKey &&
  !event.altKey &&
  !isKeyConsumingTarget(event.target)
