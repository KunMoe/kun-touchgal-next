import { isKunEnterKey, isKunImeKey } from '~/utils/kunKeyboard'

// Autocomplete.tsx 输入框上的一次按键交给谁 (纯函数, 测试在 __tests__/Autocomplete.test.ts)。不带
// 'use client': 只被 Autocomplete.tsx 导入
// - native: 不交给 useComboBox, 浏览器照常处理
// - swallow: 拦下 (preventDefault), 什么也不做
// - combobox: 交给 useComboBox
export type KunAutocompleteKeyRoute = 'native' | 'swallow' | 'combobox'

interface KunAutocompleteKeyEvent {
  key: string
  keyCode: number
  nativeEvent: { isComposing: boolean }
}

interface KunAutocompleteKeyView {
  // 动作模式 (调用点写 onAction, 见 Autocomplete.tsx 文件头)
  isAction: boolean
  isOpen: boolean
  // 列表里有没有虚拟焦点所在的项
  hasFocusedItem: boolean
}

export const kunAutocompleteKeyRoute = (
  event: KunAutocompleteKeyEvent,
  { isAction, isOpen, hasFocusedItem }: KunAutocompleteKeyView
): KunAutocompleteKeyRoute => {
  // 选字时的回车 (确认候选) 与 Esc (撤销候选) 归输入法: 否则回车提交了没输完的字, Esc 把整框还原。
  // react-aria 不看选字状态 (react-spectrum#11025), 判定见 utils/kunKeyboard.ts
  if (isKunImeKey(event) && (isKunEnterKey(event) || event.key === 'Escape')) {
    return 'native'
  }
  if (!isAction) {
    return 'combobox'
  }
  // 列表开着时 useComboBox 在 Tab 上提交虚拟焦点所在的项: 动作模式里那是一次写入, 所以 Tab 只移走焦点
  // (失焦照常关列表、留下输入的文字)
  if (event.key === 'Tab') {
    return 'native'
  }
  // 列表开着而没有虚拟焦点项 (刚打的字还没换来结果, 或按 ← → 撤掉了焦点, 或项都禁用着) 时的回车:
  // useComboBox 会把列表关上, 结果到了也不再打开。这里什么也不做, 结果到了虚拟焦点落在第一项上
  if (isKunEnterKey(event) && isOpen && !hasFocusedItem) {
    return 'swallow'
  }
  return 'combobox'
}
