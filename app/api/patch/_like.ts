import { kunTx } from '~/server/db/tx'
import { lockAdvisory } from '~/server/db/locks'
import { creditPoints, reverseCredit } from '~/server/points/account'
import { createDedupMessage } from '~/app/api/utils/message'
import { invalidateUserSession } from '~/app/api/user/session/cache'
import { invalidateUnread } from '~/app/api/message/unread/cache'
import type { KunTx } from '~/prisma/index'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { KunTxContext } from '~/server/db/tx'
import type { ContentDecision, ContentViewer } from '~/utils/content/policy'
import type { CreateMessageType } from '~/types/api/message'

// 评价 / 评论 / 资源三种点赞共用的一份流程 (T54)。三条路由各写一个描述符, 目标之间的差异
// (闸门的状态码、钉锁、通知的清理条件、各自的缓存) 都显式写在描述符里, 流程本身只在这里:
// 读目标并过闸门 → 通告锁 → 钉锁 → 点赞行 → 通知 → 萌萌点 → 登记失效 → 提交 → 会话与未读失效
export interface LikeTarget<Row extends { id: number; user_id: number }> {
  // kunTx 的名字
  name: string
  // 事务外读目标并过内容闸门 (utils/content/policy 的 decideContentAction: 不存在 → 作者本人 → 状态)
  load(id: number, viewer: ContentViewer): Promise<ContentDecision<Row>>
  // 事务里外键命中时的文案: 目标、点赞者或作者被并发删除, 请求此时已无意义, 用指向性文案
  notFound: string
  // 通告锁之后、碰点赞行之前要钉住的行; 目标已被删掉就在这里 ctx.fail
  pin?(ctx: KunTxContext, row: Row): Promise<void>
  insertLike(tx: KunTx, uid: number, row: Row): Promise<{ count: number }>
  deleteLike(tx: KunTx, uid: number, row: Row): Promise<{ count: number }>
  // 给作者的通知。类型、发信人与收件人由流程补上, 描述符写不错
  notice(row: Row): { content: string; link: string }
  // 取消点赞时按什么认出这条赞的通知, 与类型、发信人、收件人一起作删除条件。缺省按 link
  noticeMatch?(
    row: Row,
    notice: CreateMessageType
  ): Prisma.user_messageWhereInput
  // 必填: 每种目标都要对自己的共享缓存表态 (没有的写空实现), 漏了编译不过。
  // 在事务回调里登记 (ctx.afterCommit / recordKunChanges), 提交之后执行
  invalidate(ctx: KunTxContext, row: Row): void
}

// 只为让 Row 从 load 的返回类型推出来, 其余方法的参数随之定型
export const defineLikeTarget = <Row extends { id: number; user_id: number }>(
  target: LikeTarget<Row>
) => target

// 成功时返回点赞后的状态, 失败时返回文案
export const toggleLike = async <Row extends { id: number; user_id: number }>(
  target: LikeTarget<Row>,
  id: number,
  viewer: ContentViewer
): Promise<boolean | string> => {
  const { uid } = viewer
  const decision = await target.load(id, viewer)
  if (!decision.ok) {
    return decision.message
  }
  const row = decision.row
  const notice: CreateMessageType = {
    type: 'like',
    sender_id: uid,
    recipient_id: row.user_id,
    ...target.notice(row)
  }

  // deleteMany + createMany(skipDuplicates) 使并发双击不会触发 P2002/P2025
  const response = await kunTx(
    target.name,
    async (ctx) => {
      const { tx } = ctx
      // 串行化同一用户的并发 toggle: 拿锁后 deleteMany 读到的是已提交状态, 使 toggle
      // 恢复可线性化 (READ COMMITTED 下删不存在的行不持锁, 无锁时两个并发请求会双双
      // 落进 create 分支). 三种点赞共用 likeToggle 域, 键是点赞者 uid
      await lockAdvisory(tx, 'likeToggle', uid)
      await target.pin?.(ctx, row)

      const removed = await target.deleteLike(tx, uid, row)
      const isRemoved = removed.count > 0
      if (isRemoved) {
        await tx.user_message.deleteMany({
          where: {
            type: 'like',
            sender_id: uid,
            recipient_id: row.user_id,
            ...(target.noticeMatch?.(row, notice) ?? { link: notice.link })
          }
        })
      } else {
        await target.insertLike(tx, uid, row)
        await createDedupMessage(notice, tx)
      }

      if (isRemoved) {
        await reverseCredit(tx, row.user_id, 'like_received')
      } else {
        await creditPoints(tx, row.user_id, 'like_received')
      }
      target.invalidate(ctx, row)

      return !isRemoved
    },
    { violations: { P2003: target.notFound } }
  )

  if (typeof response === 'string') {
    return response
  }

  await invalidateUserSession(row.user_id)
  // 点赞创建通知、取消点赞删除通知, 两支都改作者的未读状态, 提交后失效 (L-01)
  await invalidateUnread(row.user_id).catch(() => undefined)
  return response
}
