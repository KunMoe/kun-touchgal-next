import { describe, expect, it } from 'vitest'
import {
  isKunActivationKey,
  isKunCommitEnter,
  isKunEnterKey,
  isKunImeEnter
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

describe('激活键', () => {
  it('只认回车与空格', () => {
    expect(isKunActivationKey({ key: 'Enter' })).toBe(true)
    expect(isKunActivationKey({ key: ' ' })).toBe(true)
    expect(isKunActivationKey({ key: 'Spacebar' })).toBe(false)
    expect(isKunActivationKey({ key: 'Tab' })).toBe(false)
    expect(isKunActivationKey({ key: 'Escape' })).toBe(false)
  })
})
