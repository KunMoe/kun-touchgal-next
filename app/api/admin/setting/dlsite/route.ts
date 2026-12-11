import { kunRoute } from '~/app/api/utils/kunRoute'
import { adminUpdateDlsiteSchema } from '~/validations/admin'
import { ADMIN_DLSITE_CONFIG_CACHE_DURATION } from '~/config/cache'
import { setKv } from '~/lib/redis'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import {
  ADMIN_DLSITE_REDIS_KEY,
  ADMIN_DLSITE_SETTING_KEY,
  getDlsiteConfig
} from './getDlsiteConfig'
import { toWellFormedDeep } from '~/utils/text/unicode'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  handler: () => getDlsiteConfig()
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['setting.dlsite'],
  input: adminUpdateDlsiteSchema,
  handler: async ({ input, actor }) => {
    // value 是 jsonb, 孤立代理会让整条写入被拒; 缓存与库存同一份
    const value = toWellFormedDeep(input)

    // 这两项决定全站购买菜单的去向与推广归属: 改动与审计同一个事务, 提交之后才刷缓存
    await kunTx('admin.setting.dlsite', async ({ tx }) => {
      await tx.admin_setting.upsert({
        where: { key: ADMIN_DLSITE_SETTING_KEY },
        create: { key: ADMIN_DLSITE_SETTING_KEY, value },
        update: { value }
      })

      await recordAdminAudit(tx, actor, {
        action: 'setting.dlsite',
        summary: `管理员 ${actor.name} 更新了 DLsite 推广设置\n\n${JSON.stringify(value)}`
      })
    })
    await setKv(
      ADMIN_DLSITE_REDIS_KEY,
      JSON.stringify(value),
      ADMIN_DLSITE_CONFIG_CACHE_DURATION
    )

    return {}
  }
})
