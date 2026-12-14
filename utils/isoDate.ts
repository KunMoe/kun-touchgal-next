import type { KunIsoDate } from '~/types/date'

// 服务端 DTO 与元数据日期的唯一出口。只收 Date, 拒绝 string: String(date) 与任意字符串
// 在编译期都传不进来; 缓存命中与未命中、RSC 与 Route Handler 由此产出同一个 ISO 8601 形态
export const toKunIsoDate = (date: Date): KunIsoDate =>
  date.toISOString() as KunIsoDate

export const toKunIsoDateOrNull = (date: Date | null): KunIsoDate | null =>
  date === null ? null : toKunIsoDate(date)
