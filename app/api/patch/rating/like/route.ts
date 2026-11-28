import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { lockAdvisory } from '~/server/db/locks'
import { creditPoints, reverseCredit } from '~/server/points/account'
import { createDedupMessage } from '~/app/api/utils/message'
import { invalidateUserSession } from '~/app/api/user/session/cache'
import { invalidateUnread } from '~/app/api/message/unread/cache'
import { PatchRefSelectField } from '~/constants/api/select'
import { decideContentAction } from '~/utils/content/policy'
import type { ContentViewer } from '~/utils/content/policy'

const ratingIdSchema = z.object({
  ratingId: kunId('评价 ID')
})

const toggleRatingLike = async (
  input: z.infer<typeof ratingIdSchema>,
  viewer: ContentViewer
) => {
  const { uid } = viewer
  const { ratingId } = input

  const decision = decideContentAction(
    'rating',
    await prisma.patch_rating.findUnique({
      where: { id: ratingId },
      include: { patch: { select: PatchRefSelectField } }
    }),
    viewer,
    'like'
  )
  if (!decision.ok) {
    return decision.message
  }
  const rating = decision.row

  const messageData = {
    type: 'like' as const,
    content: `赞了您的评价：${rating.short_summary.slice(0, 107)}`,
    sender_id: uid,
    recipient_id: rating.user_id,
    link: `/${rating.patch.unique_id}?tab=rating&ratingId=${rating.id}`
  }

  // deleteMany + createMany(skipDuplicates) 使并发双击不会触发 P2002/P2025
  const response = await kunTx(
    'rating.like',
    async ({ tx }) => {
      // 串行化同一用户的并发 toggle: 拿锁后 deleteMany 读到的是已提交状态, 使 toggle
      // 恢复可线性化 (READ COMMITTED 下删不存在的行不持锁, 无锁时两个并发请求会双双
      // 落进 create 分支). 三条点赞路由共用 likeToggle 域, 键是点赞者 uid
      await lockAdvisory(tx, 'likeToggle', uid)

      const removed = await tx.patch_rating_like.deleteMany({
        where: {
          patch_rating_id: ratingId,
          user_id: uid
        }
      })
      const isRemoved = removed.count > 0
      if (isRemoved) {
        await tx.user_message.deleteMany({
          where: {
            type: 'like',
            sender_id: uid,
            recipient_id: rating.user_id,
            link: messageData.link
          }
        })
      } else {
        await tx.patch_rating_like.createMany({
          data: {
            patch_rating_id: ratingId,
            user_id: uid
          },
          skipDuplicates: true
        })
        await createDedupMessage(messageData, tx)
      }

      if (isRemoved) {
        await reverseCredit(tx, rating.user_id, 'like_received')
      } else {
        await creditPoints(tx, rating.user_id, 'like_received')
      }

      return !isRemoved
    },
    // 外键命中 = 引用行被并发删除. 事务内的外键不止评价一处, 但点赞者/收件人被删时
    // 请求本身已无意义, 故用指向性文案而非 favorite 那样的通用文案
    { violations: { P2003: '评价不存在' } }
  )

  if (typeof response === 'string') {
    return response
  }

  await invalidateUserSession(rating.user_id)
  // 点赞创建通知、取消点赞删除通知, 两支都改评价作者的未读状态, 提交后失效 (L-01)
  await invalidateUnread(rating.user_id).catch(() => undefined)
  return response
}

export const PUT = kunRoute.put({
  auth: 'user',
  legacyDeny: { unauthenticated: '请先登录' },
  input: ratingIdSchema,
  handler: async ({ input, actor }) => {
    // 成功时是点赞后的布尔状态, kunRoute 的返回类型不收布尔, 在这里序列化
    const response = await toggleRatingLike(input, actor)
    return NextResponse.json(response)
  }
})
