import { differenceInSeconds } from 'date-fns'

export const formatTimeDifference = (
  pastTime: number | Date | string,
  now: number | Date = Date.now()
) => {
  const past = new Date(pastTime)
  const diffInSeconds = differenceInSeconds(now, past)

  if (diffInSeconds < 10) {
    return '数秒前'
  }

  if (diffInSeconds < 60) {
    return `${diffInSeconds} 秒前`
  } else if (diffInSeconds < 3600) {
    const minutes = Math.floor(diffInSeconds / 60)
    return `${minutes} 分钟前`
  } else if (diffInSeconds < 86400) {
    const hours = Math.floor(diffInSeconds / 3600)
    return `${hours} 小时前`
  } else if (diffInSeconds < 2592000) {
    const days = Math.floor(diffInSeconds / 86400)
    return `${days} 天前`
  } else if (diffInSeconds < 31536000) {
    const months = Math.floor(diffInSeconds / 2592000)
    return `${months} 个月前`
  } else {
    const years = Math.floor(diffInSeconds / 31536000)
    return `${years} 年前`
  }
}

// 站点时间展示固定为 UTC+8，避免 Node 服务器时区与浏览器本地时区不同导致 SSR/CSR 文本不一致。
const KUN_SITE_TIMEZONE_OFFSET_MS = 8 * 60 * 60 * 1000

const padDatePart = (value: number) => String(value).padStart(2, '0')

export const getCurrentSiteYear = () => {
  return new Date(Date.now() + KUN_SITE_TIMEZONE_OFFSET_MS).getUTCFullYear()
}

export const formatDate = (
  time: Date | string | number,
  config?: { isShowYear?: boolean; isPrecise?: boolean }
): string => {
  const date = new Date(new Date(time).getTime() + KUN_SITE_TIMEZONE_OFFSET_MS)
  const month = padDatePart(date.getUTCMonth() + 1)
  const day = padDatePart(date.getUTCDate())
  const dateText = config?.isShowYear
    ? `${date.getUTCFullYear()}-${month}-${day}`
    : `${month}-${day}`

  if (!config?.isPrecise) {
    return dateText
  }

  return `${dateText} - ${padDatePart(date.getUTCHours())}:${padDatePart(
    date.getUTCMinutes()
  )}`
}

const KUN_DAY_MS = 24 * 60 * 60 * 1000

// 站点日: 「今天」在仓库里只有这一处定义, 与上面的展示口径同为固定的 UTC+8, 不随进程的
// 时区变。每日额度的重置 (server/tasks/resetDailyTask.ts) 与按天的统计都从这里取, 不要写
// setHours(0, 0, 0, 0) 一类按宿主时区算的日界线

// 这个时刻落在哪个站点日, YYYYMMDD 的整数: 能直接比先后, 落库时也不经过时间戳列
export const getKunSiteDayKey = (at: number | Date = Date.now()): number => {
  const date = new Date(new Date(at).getTime() + KUN_SITE_TIMEZONE_OFFSET_MS)
  return (
    date.getUTCFullYear() * 10000 +
    (date.getUTCMonth() + 1) * 100 +
    date.getUTCDate()
  )
}

// 这个时刻所在站点日的 0 点
export const getKunSiteDayStart = (at: number | Date = Date.now()): Date => {
  const shifted = new Date(at).getTime() + KUN_SITE_TIMEZONE_OFFSET_MS
  return new Date(
    Math.floor(shifted / KUN_DAY_MS) * KUN_DAY_MS - KUN_SITE_TIMEZONE_OFFSET_MS
  )
}

// 这个时刻所在站点月的 1 日 0 点: 商店的「每月限购」从它起算
export const getKunSiteMonthStart = (at: number | Date = Date.now()): Date => {
  const shifted = new Date(new Date(at).getTime() + KUN_SITE_TIMEZONE_OFFSET_MS)
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1) -
      KUN_SITE_TIMEZONE_OFFSET_MS
  )
}

// 'YYYY-MM-DD' 这个站点日的最后一毫秒; 不是合法日期 (格式不对、2 月 30 日) 返回 null。
// 「有效期至 12 月 31 日」落库成它: 站点时间 12 月 31 日全天有效, 拿 formatDate 显示出来还是这一天
export const parseKunSiteDayEnd = (day: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const date = Number(match[3])
  const start = new Date(Date.UTC(year, month - 1, date))
  if (
    start.getUTCFullYear() !== year ||
    start.getUTCMonth() !== month - 1 ||
    start.getUTCDate() !== date
  ) {
    return null
  }
  return new Date(
    start.getTime() + KUN_DAY_MS - KUN_SITE_TIMEZONE_OFFSET_MS - 1
  )
}
