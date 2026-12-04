import { afterEach, describe, expect, it, vi } from 'vitest'
import { getKunSiteDayKey, getKunSiteDayStart } from '~/utils/time'

const at = (iso: string) => new Date(iso).getTime()

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('getKunSiteDayKey', () => {
  it.each([
    // 站点日在 UTC 的 16:00 换日 (北京时间 0 点)
    ['2026-11-13T15:59:59.999Z', 20261113],
    ['2026-11-13T16:00:00.000Z', 20261114],
    // 跨年
    ['2026-12-31T15:59:59.999Z', 20261231],
    ['2026-12-31T16:00:00.000Z', 20270101],
    // 闰日
    ['2028-02-28T16:00:00.000Z', 20280229],
    ['2028-02-29T16:00:00.000Z', 20280301],
    // 平年的 2 月底
    ['2027-02-28T16:00:00.000Z', 20270301]
  ])('%s 属于 %i', (iso, day) => {
    expect(getKunSiteDayKey(at(iso))).toBe(day)
    expect(getKunSiteDayKey(new Date(iso))).toBe(day)
  })

  it('不传参数时取当前时刻', () => {
    vi.useFakeTimers()
    vi.setSystemTime(at('2026-11-13T16:00:00.000Z'))

    expect(getKunSiteDayKey()).toBe(20261114)
  })

  it('相邻两天的键按先后可比', () => {
    expect(getKunSiteDayKey(at('2026-12-31T15:59:59.999Z'))).toBeLessThan(
      getKunSiteDayKey(at('2026-12-31T16:00:00.000Z'))
    )
  })
})

describe('getKunSiteDayStart', () => {
  it.each([
    ['2026-11-13T15:59:59.999Z', '2026-11-12T16:00:00.000Z'],
    ['2026-11-13T16:00:00.000Z', '2026-11-13T16:00:00.000Z'],
    ['2026-11-14T03:21:00.000Z', '2026-11-13T16:00:00.000Z'],
    ['2026-11-14T15:59:59.999Z', '2026-11-13T16:00:00.000Z']
  ])('%s 所在站点日从 %s 开始', (iso, start) => {
    expect(getKunSiteDayStart(at(iso)).toISOString()).toBe(start)
    expect(getKunSiteDayStart(new Date(iso)).toISOString()).toBe(start)
  })

  it('不传参数时取当前时刻', () => {
    vi.useFakeTimers()
    vi.setSystemTime(at('2026-11-14T03:21:00.000Z'))

    expect(getKunSiteDayStart().toISOString()).toBe('2026-11-13T16:00:00.000Z')
  })

  it('0 点与键是同一条日界线: 0 点属于这一天, 前一毫秒属于前一天', () => {
    const start = getKunSiteDayStart(at('2028-03-01T10:00:00.000Z'))

    expect(getKunSiteDayKey(start)).toBe(20280301)
    expect(getKunSiteDayKey(start.getTime() - 1)).toBe(20280229)
  })
})

// 日界线曾经是宿主时区的副产品 (cron 不传时区、统计用 setHours): 换一台主机就换一个「今天」
describe('站点日不随进程的时区变', () => {
  it.each(['UTC', 'America/Los_Angeles', 'Asia/Tokyo', 'Asia/Shanghai'])(
    'TZ=%s',
    (timezone) => {
      vi.stubEnv('TZ', timezone)
      const instant = at('2026-11-13T16:30:00.000Z')
      // 进程的时区确实换了: 同一个时刻在各时区的本地钟点不同
      expect(new Date(instant).getHours()).toBe(
        Number(
          new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            hour: 'numeric',
            hourCycle: 'h23'
          }).format(instant)
        )
      )

      expect(getKunSiteDayKey(instant)).toBe(20261114)
      expect(getKunSiteDayStart(instant).toISOString()).toBe(
        '2026-11-13T16:00:00.000Z'
      )
    }
  )
})
