import { kunRoute } from '~/app/api/utils/kunRoute'
import { adminUpdateDisableRegisterSchema } from '~/validations/admin'
import { delKv, setKv } from '~/lib/redis'
import { prisma } from '~/prisma/index'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { KUN_PATCH_DISABLE_REGISTER_KEY } from '~/config/redis'
import { getDisableRegisterStatus } from './service'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  handler: () => getDisableRegisterStatus()
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'admin.access',
  audit: ['setting.register'],
  input: adminUpdateDisableRegisterSchema,
  handler: async ({ input, actor }) => {
    if (input.disableRegister) {
      await setKv(KUN_PATCH_DISABLE_REGISTER_KEY, 'true')
    } else {
      await delKv(KUN_PATCH_DISABLE_REGISTER_KEY)
    }

    // 开关只存在 Redis 里, 没有可以同事务的库写入: 生效之后用顶层客户端记
    await recordAdminAudit(prisma, actor, {
      action: 'setting.register',
      summary: `管理员 ${actor.name} ${input.disableRegister ? '关闭' : '开启'}了用户注册`
    })

    return {}
  }
})
