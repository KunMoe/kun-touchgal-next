import { kunRoute } from '~/app/api/utils/kunRoute'
import { formatModerationContentTypeLabel } from '~/constants/moderation'
import { prisma } from '~/prisma/index'
import { kunList } from '~/server/db/lists'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { toKunIsoDate } from '~/utils/isoDate'
import {
  adminModerationBlacklistCreateSchema,
  adminModerationBlacklistDeleteSchema
} from '~/validations/admin'
import type { AdminModerationBlacklistItem } from '~/types/api/admin'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  handler: async () => {
    const data = await prisma.orm.public.moderation_blacklist
      .include('user', (user) => user.select('id', 'name', 'avatar'))
      .orderBy((rule) => rule.created.desc())
      .all()

    const items: AdminModerationBlacklistItem[] = data.map((item) => ({
      id: item.id,
      pattern: item.pattern,
      contentTypes: kunList(item.content_types),
      user: item.user,
      created: toKunIsoDate(item.created)
    }))

    return { items }
  }
})

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'admin.access',
  audit: ['moderation_blacklist.create'],
  input: adminModerationBlacklistCreateSchema,
  handler: async ({ input, actor }) => {
    const duplicated = await prisma.orm.public.moderation_blacklist
      .where({ pattern: input.pattern })
      .select('id')
      .first()
    if (duplicated) {
      return '该模式已在黑名单中'
    }

    const typeLabel = formatModerationContentTypeLabel(input.contentTypes)
    const failure = await kunTx(
      'admin.moderation.blacklist.create',
      async ({ tx }) => {
        await tx.orm.public.moderation_blacklist.create({
          pattern: input.pattern,
          content_types: input.contentTypes,
          user_id: actor.uid
        })
        await recordAdminAudit(tx, actor, {
          action: 'moderation_blacklist.create',
          summary: `管理员添加了审核黑名单模式: ${input.pattern} (生效类型: ${typeLabel})`
        })
      }
    )

    return failure ?? {}
  }
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'admin.access',
  audit: ['moderation_blacklist.delete'],
  input: adminModerationBlacklistDeleteSchema,
  handler: async ({ input, actor }) => {
    const item = await prisma.orm.public.moderation_blacklist
      .where({ id: input.blacklistId })
      .first()
    if (!item) {
      return '未找到该黑名单模式'
    }

    const failure = await kunTx(
      'admin.moderation.blacklist.delete',
      async ({ tx }) => {
        kunExisting(
          await tx.orm.public.moderation_blacklist
            .where({ id: item.id })
            .select('id')
            .deleteFirst()
        )
        await recordAdminAudit(tx, actor, {
          action: 'moderation_blacklist.delete',
          summary: `管理员删除了审核黑名单模式: ${item.pattern}`
        })
      }
    )

    return failure ?? {}
  }
})
