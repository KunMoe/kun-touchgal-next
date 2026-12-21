import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { adminCommentPaginationSchema } from '~/validations/admin'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import { commentExcerpt } from '~/server/patch/comment/html'
import type { AdminComment } from '~/types/api/admin'
import { PatchRefSelectField } from '~/constants/api/select'

// 后台评论列表里的摘要。编辑之后的响应 (update.ts) 用同一个函数算, 前端原样换进列表
export const adminCommentExcerpt = (
  row: Parameters<typeof commentExcerpt>[0]
) => commentExcerpt(row, 233)

export const getComment = async (
  input: z.infer<typeof adminCommentPaginationSchema>
) => {
  const { search, searchType, userId } = input
  const normalizedSearch = search?.trim()

  const where = (() => {
    if (searchType === 'user' && userId) {
      return { user_id: userId }
    }

    if (!normalizedSearch) {
      return {}
    }

    return {
      content: {
        contains: normalizedSearch,
        mode: 'insensitive' as const
      }
    }
  })()

  const [data, total] = await Promise.all([
    prisma.patch_comment.findMany({
      where,
      // 只按主键排: created 没有单独的索引, 按它排每页都要排序整张 patch_comment; id 自增, 与 created 同序
      ...kunPageSlice(input, [{ id: 'desc' }]),
      include: {
        patch: { select: PatchRefSelectField },
        user: {
          select: {
            id: true,
            name: true,
            avatar: true
          }
        },
        _count: {
          select: {
            like_by: true
          }
        }
      }
    }),
    prisma.patch_comment.count({ where })
  ])

  const comments: AdminComment[] = data.map((comment) => ({
    id: comment.id,
    uniqueId: comment.patch.unique_id,
    user: comment.user,
    content: adminCommentExcerpt(comment),
    patchName: comment.patch.name,
    patchId: comment.patch_id,
    like: comment._count.like_by,
    status: comment.status,
    created: toKunIsoDate(comment.created)
  }))

  return { comments, total }
}
