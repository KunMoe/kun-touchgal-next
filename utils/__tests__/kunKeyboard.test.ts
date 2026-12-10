import { describe, expect, it } from 'vitest'
import {
  isKunActivationKey,
  isKunCommitEnter,
  isKunEnterKey,
  isKunImeEnter,
  isKunImeKey
} from '../kunKeyboard'

const key = (key: string, keyCode: number, isComposing: boolean) => ({
  key,
  keyCode,
  nativeEvent: { isComposing }
})

// 各浏览器在「输入法确认候选」那一下回车上给出的事件, 与普通按键的对照
const CASES = [
  {
    name: '普通回车',
    event: key('Enter', 13, false),
    enter: true,
    ime: false,
    commit: true
  },
  {
    name: 'Chrome / Firefox 的确认回车: isComposing 为真',
    event: key('Enter', 229, true),
    enter: true,
    ime: true,
    commit: false
  },
  {
    name: 'isComposing 为真但 keyCode 仍是 13',
    event: key('Enter', 13, true),
    enter: true,
    ime: true,
    commit: false
  },
  {
    name: 'Safari 的确认回车: compositionend 先到, isComposing 已复位, 只剩 keyCode 229',
    event: key('Enter', 229, false),
    enter: true,
    ime: true,
    commit: false
  },
  {
    name: '安卓虚拟键盘的普通按键: keyCode 229 但不是回车',
    event: key('Unidentified', 229, false),
    enter: false,
    ime: false,
    commit: false
  },
  {
    name: 'Windows 上选字过程中的按键: key 是 Process',
    event: key('Process', 229, true),
    enter: false,
    ime: false,
    commit: false
  },
  {
    name: '别的键',
    event: key('a', 65, false),
    enter: false,
    ime: false,
    commit: false
  }
]

describe('回车判定', () => {
  it.each(CASES)('$name', ({ event, enter, ime, commit }) => {
    expect(isKunEnterKey(event)).toBe(enter)
    expect(isKunImeEnter(event)).toBe(ime)
    expect(isKunCommitEnter(event)).toBe(commit)
  })

  it('确认与选字互斥: 是回车时两者恰有一个为真', () => {
    for (const { event } of CASES.filter((item) => item.enter)) {
      expect(isKunCommitEnter(event)).toBe(!isKunImeEnter(event))
    }
  })
})

// Esc 清空输入框 (components/ui/textField.tsx) 只在不是输入法按键时生效
describe('输入法按键', () => {
  it.each([
    {
      name: '普通 Esc',
      event: key('Escape', 27, false),
      ime: false
    },
    {
      name: 'Chrome / Firefox 选字中的 Esc: isComposing 为真',
      event: key('Escape', 229, true),
      ime: true
    },
    {
      name: 'Safari 撤销候选的 Esc: compositionend 先到, isComposing 已复位, 只剩 keyCode 229',
      event: key('Escape', 229, false),
      ime: true
    }
  ])('$name', ({ event, ime }) => {
    expect(isKunImeKey(event)).toBe(ime)
  })

  it('只看输入法的痕迹, 不认键: 安卓虚拟键盘的普通按键同样为真, 调用方先认出是哪个键', () => {
    expect(isKunImeKey(key('Unidentified', 229, false))).toBe(true)
  })

  it('回车的输入法判定就是「是回车」加上它', () => {
    for (const { event } of CASES) {
      expect(isKunImeEnter(event)).toBe(
        isKunEnterKey(event) && isKunImeKey(event)
      )
    }
  })
})

describe('激活键', () => {
  it('只认回车与空格', () => {
    expect(isKunActivationKey({ key: 'Enter' })).toBe(true)
    expect(isKunActivationKey({ key: ' ' })).toBe(true)
    expect(isKunActivationKey({ key: 'Spacebar' })).toBe(false)
    expect(isKunActivationKey({ key: 'Tab' })).toBe(false)
    expect(isKunActivationKey({ key: 'Escape' })).toBe(false)
  })
})
