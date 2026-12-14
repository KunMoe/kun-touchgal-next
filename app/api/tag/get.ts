import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getTagByIdSchema } from '~/validations/tag'
import { toKunIsoDate } from '~/utils/isoDate'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { TagDetail } from '~/types/api/tag'

export const tagDetailSelect = {
  id: true,
  name: true,
  count: true,
  alias: true,
  introduction: true,
  created: true,
  user: {
    select: {
      id: true,
      name: true,
      avatar: true
    }
  }
} satisfies Prisma.patch_tagSelect

type TagDetailRow = Prisma.patch_tagGetPayload<{
  select: typeof tagDetailSelect
}>

export const toTagDetail = (row: TagDetailRow): TagDetail => ({
  id: row.id,
  name: row.name,
  count: row.count,
  alias: row.alias,
  introduction: row.introduction,
  created: toKunIsoDate(row.created),
  user: row.user
})

export const getTagById = async (
  input: z.infer<typeof getTagByIdSchema>
): Promise<TagDetail | string> => {
  const { tagId } = input

  const row = await prisma.patch_tag.findUnique({
    where: { id: tagId },
    select: tagDetailSelect
  })
  if (!row) {
    return '未找到标签'
  }

  return toTagDetail(row)
}
