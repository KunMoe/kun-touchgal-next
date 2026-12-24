import * as z from 'zod'
import { kunModels } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { toTermItem } from '~/server/term/item'
import { getTagByIdSchema } from '~/validations/tag'
import { toKunIsoDate } from '~/utils/isoDate'
import type { TagDetail } from '~/types/api/tag'
import type { KunRowOf } from '~/prisma/builder'

export const tagDetailSelect = kunModels.game_tag.fragment((tags) =>
  tags
    .select('id', 'name', 'count', 'alias', 'introduction', 'created')
    .include('user', (user) => user.select('id', 'name', 'avatar'))
)

type TagDetailRow = KunRowOf<typeof tagDetailSelect>

export const toTagDetail = (row: TagDetailRow): TagDetail => ({
  ...toTermItem(row),
  introduction: row.introduction,
  created: toKunIsoDate(row.created),
  user: row.user
})

export const getTagById = async (
  input: z.infer<typeof getTagByIdSchema>
): Promise<TagDetail | string> => {
  const { tagId } = input

  const row = await prisma.orm.public.game_tag
    .where({ id: tagId })
    .with(tagDetailSelect)
    .first()
  if (!row) {
    return '未找到标签'
  }

  return toTagDetail(row)
}
