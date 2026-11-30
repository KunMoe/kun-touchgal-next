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
//
// 请求带期望状态 isLike, 不按服务端读到的当前状态翻转: 重试、陈旧按钮、另一个标签页发来的同一
// 意图到这里是空操作。所以事务内的副作用 (通知的增删、萌萌点) 一律以点赞行的 count 为门,
// 已处于目标状态时 count 为 0, 一样也不做; 提交后的失效不门控 (多一次 DEL 无害)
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

// 成功时返回点赞后的状态 (恒等于 isLike), 失败时返回文案
export const setLike = async <Row extends { id: number; user_id: number }>(
  target: LikeTarget<Row>,
  id: number,
  viewer: ContentViewer,
  isLike: boolean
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

  // createMany(skipDuplicates) / deleteMany 使并发的同一意图不会触发 P2002/P2025
  const response = await kunTx(
    target.name,
    async (ctx) => {
      const { tx } = ctx
      // 串行化同一用户的并发点赞。期望状态加上 count 门控, 理论上不靠这把锁也不会重复记账,
      // 去掉它要先有真库的并发契约 (T54 切片 4)。三种点赞共用 likeToggle 域, 键是点赞者 uid
      await lockAdvisory(tx, 'likeToggle', uid)
      await target.pin?.(ctx, row)

      if (isLike) {
        const { count } = await target.insertLike(tx, uid, row)
        if (count > 0) {
          await createDedupMessage(notice, tx)
          await creditPoints(tx, row.user_id, 'like_received')
        }
      } else {
        const { count } = await target.deleteLike(tx, uid, row)
        if (count > 0) {
          await tx.user_message.deleteMany({
            where: {
              type: 'like',
              sender_id: uid,
              recipient_id: row.user_id,
              ...(target.noticeMatch?.(row, notice) ?? { link: notice.link })
            }
          })
          await reverseCredit(tx, row.user_id, 'like_received')
        }
      }
      target.invalidate(ctx, row)

      return isLike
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
