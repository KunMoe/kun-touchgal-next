import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { defineLikeTarget, toggleLike } from '~/app/api/patch/_like'
import { recordKunChanges } from '~/server/cache/publish'
import { decideContentAction } from '~/utils/content/policy'

const resourceIdSchema = z.object({
  resourceId: kunId('资源 ID')
})

const resourceLikeTarget = defineLikeTarget({
  name: 'resource.like',
  load: async (id, viewer) =>
    decideContentAction(
      'resource',
      await prisma.patch_resource.findUnique({
        where: { id },
        include: {
          patch: { select: { name: true, unique_id: true } }
        }
      }),
      viewer,
      'like'
    ),
  notFound: '未找到资源',
  insertLike: (tx, uid, resource) =>
    tx.user_patch_resource_like_relation.createMany({
      data: { user_id: uid, resource_id: resource.id },
      skipDuplicates: true
    }),
  deleteLike: (tx, uid, resource) =>
    tx.user_patch_resource_like_relation.deleteMany({
      where: { user_id: uid, resource_id: resource.id }
    }),
  notice: (resource) => ({
    content: `赞了您在「${resource.patch.name}」下发布的资源`,
    link: `/${resource.patch.unique_id}?tab=resources&resourceSection=${resource.section}&resourceId=${resource.id}`
  }),
  invalidate: (ctx, resource) =>
    recordKunChanges(ctx, [
      {
        kind: 'resourceReaction',
        patchId: resource.patch_id,
        reaction: 'like'
      }
    ])
})

export const PUT = kunRoute.put({
  auth: 'user',
  input: resourceIdSchema,
  handler: async ({ input, actor }) => {
    // 成功时是点赞后的布尔状态, kunRoute 的返回类型不收布尔, 在这里序列化
    const response = await toggleLike(
      resourceLikeTarget,
      input.resourceId,
      actor
    )
    return NextResponse.json(response)
  }
})
