import { getKunQuotaRemaining } from '~/utils/dailyQuota'
import type { KunDailyQuota } from '~/utils/dailyQuota'

// 发布资源弹窗头部的额度说明, 整段从会话里的值对象推出: 上限、已用、剩余都不在组件里另写。
// 写成纯函数是为了在 node 下钉住「哪个数是已用、哪个数是剩余」: 这里曾把已用量显示成剩余额度
export const kunUploadQuotaView = (quota: KunDailyQuota) => ({
  limit: `每日上传总额度为 ${quota.limit / 1024}GB (${quota.limit}MB)，上传越多可用额度越高。`,
  usage: `今日已用 ${quota.used.toFixed(3)} MB，剩余 ${getKunQuotaRemaining(quota).toFixed(3)} MB`,
  percent: Math.min((quota.used / quota.limit) * 100, 100)
})
