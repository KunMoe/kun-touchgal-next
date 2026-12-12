import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  formatDate,
  getKunSiteDayKey,
  getKunSiteDayStart,
  getKunSiteMonthStart,
  parseKunSiteDayEnd
} from '~/utils/time'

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

// 按进程时区算日界线 (审核统计曾经用 setHours) 的话, 换一台主机就换一个「今天」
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

describe('getKunSiteMonthStart', () => {
  it.each([
    // 站点月在 UTC 前一天的 16:00 换月 (北京时间 1 日 0 点)
    ['2026-11-30T15:59:59.999Z', '2026-10-31T16:00:00.000Z'],
    ['2026-11-30T16:00:00.000Z', '2026-11-30T16:00:00.000Z'],
    ['2026-11-15T03:21:00.000Z', '2026-10-31T16:00:00.000Z'],
    // 跨年
    ['2026-12-31T15:59:59.999Z', '2026-11-30T16:00:00.000Z'],
    ['2026-12-31T16:00:00.000Z', '2026-12-31T16:00:00.000Z'],
    ['2027-01-20T00:00:00.000Z', '2026-12-31T16:00:00.000Z'],
    // 闰年 2 月
    ['2028-02-29T15:00:00.000Z', '2028-01-31T16:00:00.000Z'],
    ['2028-02-29T16:00:00.000Z', '2028-02-29T16:00:00.000Z']
  ])('%s 所在站点月从 %s 开始', (iso, start) => {
    expect(getKunSiteMonthStart(at(iso)).toISOString()).toBe(start)
    expect(getKunSiteMonthStart(new Date(iso)).toISOString()).toBe(start)
  })

  it('月起点属于这个月, 前一毫秒属于上个月', () => {
    const start = getKunSiteMonthStart(at('2026-12-15T00:00:00.000Z'))

    expect(getKunSiteDayKey(start)).toBe(20261201)
    expect(getKunSiteDayKey(start.getTime() - 1)).toBe(20261130)
    expect(getKunSiteMonthStart(start).toISOString()).toBe(start.toISOString())
  })

  it('不传参数时取当前时刻', () => {
    vi.useFakeTimers()
    vi.setSystemTime(at('2026-11-30T16:00:00.000Z'))

    expect(getKunSiteMonthStart().toISOString()).toBe(
      '2026-11-30T16:00:00.000Z'
    )
  })

  it.each(['UTC', 'America/Los_Angeles', 'Asia/Shanghai'])(
    '不随进程时区变 (TZ=%s)',
    (timezone) => {
      vi.stubEnv('TZ', timezone)

      expect(
        getKunSiteMonthStart(at('2026-11-30T16:00:00.000Z')).toISOString()
      ).toBe('2026-11-30T16:00:00.000Z')
    }
  )
})

describe('parseKunSiteDayEnd', () => {
  it.each([
    ['2026-12-31', '2026-12-31T15:59:59.999Z'],
    ['2026-01-01', '2026-01-01T15:59:59.999Z'],
    ['2028-02-29', '2028-02-29T15:59:59.999Z']
  ])('%s 是这个站点日的最后一毫秒 %s', (day, end) => {
    const result = parseKunSiteDayEnd(day)

    expect(result?.toISOString()).toBe(end)
    // 拿 formatDate 显示出来还是这一天, 再过一毫秒就是下一天
    expect(formatDate(result!, { isShowYear: true })).toBe(day)
    expect(formatDate(result!.getTime() + 1, { isShowYear: true })).not.toBe(
      day
    )
  })

  it.each([
    '2026-02-30',
    '2027-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '2026-1-01',
    '2026/01/01',
    '20260101',
    '2026-01-01T00:00',
    ' 2026-01-01',
    ''
  ])('%j 不是合法的日期 → null', (day) => {
    expect(parseKunSiteDayEnd(day)).toBeNull()
  })

  it('不随进程时区变', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles')

    expect(parseKunSiteDayEnd('2026-12-31')?.toISOString()).toBe(
      '2026-12-31T15:59:59.999Z'
    )
  })
})
