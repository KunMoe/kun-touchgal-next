import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunTx } from '~/server/db/tx'
import { gameCompanyChangeSchema } from '~/validations/game'
import { enqueueSearchOutbox } from '~/server/search/sync'
import { invalidateCompanyListCache } from '~/server/company/cache'
import { gameRelationHandler } from '~/app/api/game/introduction/_relationRoute'
import { getGameCompanyItems } from '~/app/api/game/_queries'

const handleGameCompanyAction = (type: 'add' | 'delete') => {
  const isAdd = type === 'add'
  return async (
    input: z.infer<typeof gameCompanyChangeSchema>
  ): Promise<boolean | string> => {
    const { gameId, companyId } = input

    return await kunTx(`game.company.${type}`, async ({ tx: prisma }) => {
      const existing = await prisma.orm.public.game_company_relation
        .where({ game_id: gameId })
        .where((link) => link.company_id.in(companyId))
        .select('company_id')
        .all()
      const existingIds = new Set(existing.map((r) => r.company_id))

      const affected = isAdd
        ? companyId.filter((id) => !existingIds.has(id))
        : companyId.filter((id) => existingIds.has(id))

      if (affected.length === 0) {
        return false
      }

      if (isAdd) {
        await prisma.orm.public.game_company_relation.createAndCount(
          affected.map((id) => ({
            game_id: gameId,
            company_id: id
          }))
        )
      } else {
        await prisma.orm.public.game_company_relation
          .where({ game_id: gameId })
          .where((link) => link.company_id.in(affected))
          .deleteAndCount()
      }

      // 事务性入队：与标签/会社变更原子提交，关闭崩溃丢失窗口
      await enqueueSearchOutbox(prisma, gameId)

      return true
    })
  }
}

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'company.manage',
  input: gameCompanyChangeSchema,
  handler: gameRelationHandler({
    mutate: handleGameCompanyAction('add'),
    invalidateListCache: invalidateCompanyListCache,
    readItems: getGameCompanyItems
  })
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'company.manage',
  input: gameCompanyChangeSchema,
  handler: gameRelationHandler({
    mutate: handleGameCompanyAction('delete'),
    invalidateListCache: invalidateCompanyListCache,
    readItems: getGameCompanyItems
  })
})
