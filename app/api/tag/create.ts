import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunViolationOf } from '~/server/db/violations'
import { findTermConflict, tagTerms } from '~/server/term/identity'
import { toTermItem } from '~/server/term/item'
import { createTagSchema } from '~/validations/tag'
import { invalidateTagListCache } from '~/server/tag/cache'

export const createTag = async (
  input: z.infer<typeof createTagSchema>,
  uid: number
) => {
  const { name, introduction = '', alias = [] } = input

  const conflict = await findTermConflict(prisma, tagTerms, {
    name,
    alias
  })
  if (conflict) {
    return conflict
  }

  let newTag
  try {
    newTag = await prisma.orm.public.game_tag
      .select('id', 'name', 'count', 'alias')
      .create({ user_id: uid, name, introduction, alias })
  } catch (error) {
    // name 唯一索引兜底并发创建: 上面的查重与 create 之间有窗口
    if (kunViolationOf(error) === 'unique') {
      return '这个标签已经存在了'
    }
    throw error
  }
  await invalidateTagListCache()

  return toTermItem(newTag)
}
