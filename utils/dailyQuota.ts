import { RESOURCE_DAILY_UPLOAD_LIMIT_MB } from '~/constants/resource'

// 每日额度在读侧的形状: 已用量与上限成对下发, 哪个数是什么由类型自己说。原来下发的是一个叫
// dailyUploadLimit 的裸数字, 装的其实是已用量, 被按字面读成「今日剩余上传额度」显示过 (D07-01),
// 上限则由客户端另抄一份字面量。剩余量不下发, 由 getKunQuotaRemaining 从这一对推出
export interface KunDailyQuota {
  used: number
  limit: number
}

export const toKunDailyUploadQuota = (usedMb: number): KunDailyQuota => ({
  used: usedMb,
  limit: RESOURCE_DAILY_UPLOAD_LIMIT_MB
})

export const getKunQuotaRemaining = ({ used, limit }: KunDailyQuota) =>
  Math.max(0, limit - used)
