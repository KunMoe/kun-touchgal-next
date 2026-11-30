import { kunRoute } from '~/app/api/utils/kunRoute'
import { adminUpdateRedirectSchema } from '~/validations/admin'
import { ADMIN_REDIRECT_CONFIG_CACHE_DURATION } from '~/config/cache'
import { setKv } from '~/lib/redis'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import {
  ADMIN_REDIRECT_REDIS_KEY,
  ADMIN_REDIRECT_SETTING_KEY,
  getRedirectConfig
} from './getRedirectConfig'
import { invalidateAllUserSessions } from '~/app/api/user/session/cache'
import { toWellFormedDeep } from '~/utils/text/unicode'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  handler: () => getRedirectConfig()
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['setting.redirect'],
  input: adminUpdateRedirectSchema,
  handler: async ({ input, actor }) => {
    // value 是 jsonb, 孤立代理会让整条写入被拒; 缓存与库存同一份
    const value = toWellFormedDeep(input)
    // 事实源写穿 admin_setting 表, Redis 仅作缓存 (volatile-lfu 下带 TTL 的键会被驱逐)。
    // 审计与它同一个事务: 跳转设置决定全站外链去哪里, 改动必须留痕
    await kunTx('admin.setting.redirect', async ({ tx }) => {
      await tx.admin_setting.upsert({
        where: { key: ADMIN_REDIRECT_SETTING_KEY },
        create: { key: ADMIN_REDIRECT_SETTING_KEY, value },
        update: { value }
      })
      await recordAdminAudit(tx, actor, {
        action: 'setting.redirect',
        summary: `管理员 ${actor.name} 更新了外链跳转设置\n\n${JSON.stringify(value)}`
      })
    })
    await setKv(
      ADMIN_REDIRECT_REDIS_KEY,
      JSON.stringify(value),
      ADMIN_REDIRECT_CONFIG_CACHE_DURATION
    )
    await invalidateAllUserSessions()
    return {}
  }
})
