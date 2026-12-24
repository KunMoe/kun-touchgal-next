import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunTx } from '~/server/db/tx'
import { gameTagChangeSchema } from '~/validations/game'
import { enqueueSearchOutbox } from '~/server/search/sync'
import { invalidateTagListCache } from '~/server/tag/cache'
import { gameRelationHandler } from '~/app/api/game/introduction/_relationRoute'
import { getGameTagItems } from '~/app/api/game/_queries'

const handleGameTagAction = (type: 'add' | 'delete') => {
  const isAdd = type === 'add'
  return async (
    input: z.infer<typeof gameTagChangeSchema>
  ): Promise<boolean | string> => {
    const { gameId, tagId } = input

    return await kunTx(`game.tag.${type}`, async ({ tx: prisma }) => {
      const existing = await prisma.orm.public.game_tag_relation
        .where({ game_id: gameId })
        .where((link) => link.tag_id.in(tagId))
        .select('tag_id')
        .all()
      const existingIds = new Set(existing.map((r) => r.tag_id))

      const affected = isAdd
        ? tagId.filter((id) => !existingIds.has(id))
        : tagId.filter((id) => existingIds.has(id))

      if (affected.length === 0) {
        return false
      }

      if (isAdd) {
        await prisma.orm.public.game_tag_relation.createAndCount(
          affected.map((id) => ({ game_id: gameId, tag_id: id }))
        )
      } else {
        await prisma.orm.public.game_tag_relation
          .where({ game_id: gameId })
          .where((link) => link.tag_id.in(affected))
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
  capability: 'tag.manage',
  input: gameTagChangeSchema,
  handler: gameRelationHandler({
    mutate: handleGameTagAction('add'),
    invalidateListCache: invalidateTagListCache,
    readItems: getGameTagItems
  })
})

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'tag.manage',
  input: gameTagChangeSchema,
  handler: gameRelationHandler({
    mutate: handleGameTagAction('delete'),
    invalidateListCache: invalidateTagListCache,
    readItems: getGameTagItems
  })
})
