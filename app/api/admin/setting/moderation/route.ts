import { kunRoute } from '~/app/api/utils/kunRoute'
import { adminUpdateModerationSettingSchema } from '~/validations/admin'
import { delKv, setKv } from '~/lib/redis'
import {
  KUN_MODERATION_DRY_RUN_KEY,
  KUN_MODERATION_ENABLED_KEY
} from '~/config/redis'
import { prisma } from '~/prisma/index'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { clearModerationConfigCache } from '~/server/moderation/config'
import { getModerationSetting } from './service'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  handler: () => getModerationSetting()
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['setting.moderation'],
  input: adminUpdateModerationSettingSchema,
  handler: async ({ input, actor }) => {
    const previous = await getModerationSetting()

    if (input.enabled) {
      await setKv(KUN_MODERATION_ENABLED_KEY, 'true')
    } else {
      await delKv(KUN_MODERATION_ENABLED_KEY)
    }
    if (input.dryRun) {
      await setKv(KUN_MODERATION_DRY_RUN_KEY, 'true')
    } else {
      await delKv(KUN_MODERATION_DRY_RUN_KEY)
    }
    clearModerationConfigCache()

    await recordAdminAudit(prisma, actor, {
      action: 'setting.moderation',
      summary: `管理员 ${actor.name} 更新了 AI 审核设置\n启用审核: ${previous.enabled} -> ${input.enabled}\n灰度模式: ${previous.dryRun} -> ${input.dryRun}`
    })

    return {}
  }
})
