import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunList } from '~/server/db/lists'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { recordKunChanges } from '~/server/cache/publish'
import { findTermConflict, tagTerms } from '~/server/term/identity'
import { updateTagSchema } from '~/validations/tag'
import { invalidateTagListCache } from '~/server/tag/cache'
import {
  enqueueSearchOutboxBatch,
  kickSearchOutboxDrain
} from '~/server/search/sync'
import { tagDetailSelect, toTagDetail } from './get'
import type { TagDetail } from '~/types/api/tag'

export const updateTag = async (input: z.infer<typeof updateTagSchema>) => {
  const { tagId, name, introduction = '', alias = [] } = input

  const currentTag = await prisma.orm.public.game_tag
    .where({ id: tagId })
    .select('id', 'name', 'alias')
    .first()
  const conflict = await findTermConflict(prisma, tagTerms, {
    name,
    alias,
    self: currentTag && {
      ...currentTag,
      alias: kunList(currentTag.alias)
    }
  })
  if (conflict) {
    return conflict
  }

  // 索引文档内嵌标签名，改名须重建全部关联 game 的文档；仅改简介/别名不入文档
  //（别名解析在查询期实时读库），无需入队
  const shouldSyncSearch = !!currentTag && currentTag.name !== name

  // 事务性入队：标签变更与写出箱入队原子提交，关闭崩溃丢失窗口
  const result = await kunTx(
    'tag.update',
    async (ctx) => {
      const { tx } = ctx
      const updatedRow = kunExisting(
        await tx.orm.public.game_tag
          .with(tagDetailSelect)
          .where({ id: tagId })
          .updateFirst({ name, introduction, alias })
      )
      const newTag: TagDetail = toTagDetail(updatedRow)
      const gameIds = shouldSyncSearch
        ? (
            await tx.orm.public.game_tag_relation
              .where({ tag_id: tagId })
              .select('game_id')
              .all()
          ).map((relation) => relation.game_id)
        : []
      await enqueueSearchOutboxBatch(tx, gameIds)
      if (shouldSyncSearch) {
        recordKunChanges(ctx, [
          { kind: 'taxonomyRenamed', taxonomy: 'tag', gameIds }
        ])
      }
      return { newTag, gameIds }
    },
    // name 唯一索引兜底并发改名
    { violations: { unique: '这个标签已经存在了' } }
  )
  if (typeof result === 'string') {
    return result
  }
  const { newTag, gameIds } = result
  await invalidateTagListCache()
  if (gameIds.length > 0) {
    kickSearchOutboxDrain()
  }

  return newTag
}
