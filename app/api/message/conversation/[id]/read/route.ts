import { prisma } from '~/prisma/index'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { parseConversationId } from '~/validations/conversation'
import { getUnreadMessageStatus } from '~/app/api/message/unread/service'
import { invalidateUnread } from '~/server/message/unread/cache'

const markConversationAsRead = async (conversationId: number, uid: number) => {
  const conversation = await prisma.orm.public.user_conversation
    .where({ id: conversationId })
    .first()

  if (!conversation) {
    return '会话不存在'
  }

  if (conversation.user_a_id !== uid && conversation.user_b_id !== uid) {
    return '无权访问此会话'
  }

  // 未读只有会话行上的计数一个事实源, 已读只把自己那一列清零。这一条 UPDATE 与发送事务末尾
  // 的递增争同一把行锁, 后到的一方拿到锁后库重新求值 WHERE, 两者就此串行, 不需要事务或显式锁
  // (原来事务首条的 FOR UPDATE 守的是逐条消息的 status 与计数的一致, status 退役后没有对象)。
  // 命中 0 行是会话在上面的读取之后被删了: 回业务错误, 不失效缓存
  const isUserA = conversation.user_a_id === uid
  const count = await prisma.orm.public.user_conversation
    .where(
      isUserA
        ? { id: conversationId, user_a_id: uid }
        : { id: conversationId, user_b_id: uid }
    )
    .updateAndCount(
      isUserA ? { user_a_unread_count: 0 } : { user_b_unread_count: 0 }
    )

  return count === 0 ? '会话不存在' : {}
}

export const PUT = kunRoute.put({
  auth: 'user',
  params: ({ id }) => parseConversationId(id),
  handler: async ({ params: conversationId, actor: payload }) => {
    const readResponse = await markConversationAsRead(
      conversationId,
      payload.uid
    )
    if (typeof readResponse === 'string') {
      return readResponse
    }

    await invalidateUnread(payload.uid)
    return getUnreadMessageStatus(payload.uid)
  }
})
