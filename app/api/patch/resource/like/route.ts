import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { defineLikeTarget, setLike } from '~/app/api/patch/_like'
import { patchResourceLikeSchema } from '~/validations/patch'
import { recordKunChanges } from '~/server/cache/publish'
import { decideContentAction } from '~/utils/content/policy'
import {
  buildResourceLink,
  resourceLikeLinkVariants
} from '~/utils/patch/patchLink'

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
    link: buildResourceLink(resource.patch.unique_id, resource.id)
  }),
  // 改分区之前点的赞, 通知里带着当时的分区 (T55 之前的链接都带): 新旧形态一起认
  noticeMatch: (resource) => ({
    link: {
      in: resourceLikeLinkVariants(resource.patch.unique_id, resource.id)
    }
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
  input: patchResourceLikeSchema,
  handler: async ({ input, actor }) => {
    // 成功时是点赞后的布尔状态, kunRoute 的返回类型不收布尔, 在这里序列化
    const response = await setLike(
      resourceLikeTarget,
      input.resourceId,
      actor,
      input.isLike
    )
    return NextResponse.json(response)
  }
})
