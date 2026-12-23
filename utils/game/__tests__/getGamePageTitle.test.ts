import { describe, expect, it } from 'vitest'
import { getGamePageTitle } from '~/utils/game/getGamePageTitle'

describe('getGamePageTitle', () => {
  it.each([
    [['windows'], 'X | Y | PC 游戏'],
    [['apk'], 'X | Y | 安卓游戏'],
    [['windows', 'apk'], 'X | Y | PC + 安卓'],
    [['apk', 'windows', 'macos'], 'X | Y | PC + 安卓']
  ])('有别名、平台 %j 时为「名 | 别名 | 平台」', (platform, title) => {
    expect(getGamePageTitle({ name: 'X', alias: ['Y', 'Z'], platform })).toBe(
      title
    )
  })

  it('没有别名时只拼名字与平台', () => {
    expect(
      getGamePageTitle({ name: 'X', alias: [], platform: ['windows'] })
    ).toBe('X | PC 游戏')
  })

  it.each([[[]], [['macos', 'emulator']], [['linux', 'ipa', 'other']]])(
    '平台 %j 既没有 windows 也没有 apk 时不留悬空的分隔符',
    (platform) => {
      expect(getGamePageTitle({ name: 'X', alias: ['Y'], platform })).toBe(
        'X | Y'
      )
      expect(getGamePageTitle({ name: 'X', alias: [], platform })).toBe('X')
    }
  )
})
