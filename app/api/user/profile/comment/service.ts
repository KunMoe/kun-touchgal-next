import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getUserInfoSchema } from '~/validations/user'
import { commentExcerpt } from '~/server/patch/comment/html'
import { PatchRefSelectField } from '~/constants/api/select'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import type { UserComment } from '~/types/api/user'
import { isContentVisible } from '~/utils/content/policy'
import { commentContainerWhere } from '~/server/content/visibility'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'

export const getUserComment = async (
  input: z.infer<typeof getUserInfoSchema>,
  viewer: KunViewer
) => {
  const { uid } = input
  // 评论自身可见, 且所属资源 (若有) 对 viewer 可见: 资源被隐藏或仍在待审时, 它下面的评论不列出
  const visibilityWhere = commentContainerWhere(viewer)

  const [data, total] = await Promise.all([
    prisma.patch_comment.findMany({
      where: { user_id: uid, ...visibilityWhere },
      select: {
        id: true,
        content: true,
        content_html: true,
        content_html_version: true,
        user_id: true,
        patch_id: true,
        resource_id: true,
        created: true,
        patch: { select: PatchRefSelectField },
        parent: {
          select: {
            status: true,
            user_id: true,
            user: { select: { name: true } }
          }
        },
        // user_id 过滤对返回行恒真, 勿删: 无外层条件时 Prisma 把 _count
        // 编译成点赞表整表 GROUP BY, 有它才下推成按该用户聚合
        _count: {
          select: { like_by: { where: { comment: { user_id: uid } } } }
        }
      },
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
    }),
    prisma.patch_comment.count({
      where: { user_id: uid, ...visibilityWhere }
    })
  ])

  const comments: UserComment[] = data.map((comment) => {
    // 父评论对 viewer 不可见时不显示引用信息 (待审的只给父评论作者与管理员看, 隐藏的谁都不给)
    const parentVisible =
      !!comment.parent && isContentVisible('comment', comment.parent, viewer)

    return {
      id: comment.id,
      patchUniqueId: comment.patch.unique_id,
      content: commentExcerpt(comment, 233),
      like: comment._count.like_by,
      userId: comment.user_id,
      patchId: comment.patch_id,
      resourceId: comment.resource_id,
      patchName: comment.patch.name,
      created: toKunIsoDate(comment.created),
      quotedUserUid: parentVisible ? comment.parent?.user_id : undefined,
      quotedUsername: parentVisible ? comment.parent?.user.name : undefined
    }
  })

  return { comments, total }
}
