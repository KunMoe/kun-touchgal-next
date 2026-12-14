import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import { commentContainerWhere } from '~/server/content/visibility'

const commentIdSchema = z.object({
  commentId: kunId('评论 ID')
})

const getCommentMarkdown = async (
  input: z.infer<typeof commentIdSchema>,
  viewer: KunViewer
) => {
  const { commentId } = input

  const comment = await prisma.patch_comment.findFirst({
    where: { id: commentId, ...commentContainerWhere(viewer) },
    select: {
      content: true,
      is_spoiler: true
    }
  })

  // 已删除与对查看者不可见同一文案, 与 PUT 一致, 不泄露存在性;
  // 不能回成功形状的空对象: 客户端会打开空编辑器、剧透开关为关
  if (!comment) {
    return '未找到该评论'
  }

  return {
    content: comment.content,
    isSpoiler: comment.is_spoiler
  }
}

export const GET = kunRoute.get({
  auth: 'user',
  input: commentIdSchema,
  handler: ({ input, actor }) => getCommentMarkdown(input, actor)
})
