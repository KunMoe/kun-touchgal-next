import * as z from 'zod'
import { or } from '@prisma/orm-postgres/orm-client'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import {
  getConversationsSchema,
  createConversationSchema
} from '~/validations/conversation'
import { invalidateUserSession } from '~/server/auth/sessionCache'
import { kunTx } from '~/server/db/tx'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { kunViolationOf } from '~/server/db/violations'
import { toKunIsoDate } from '~/utils/isoDate'
import { spendOnConversation } from '~/server/points/account'
import { can } from '~/constants/permission'
import {
  meetsPointGate,
  POINT_GATE_MESSAGE,
  POINT_RULES
} from '~/constants/points'
import type { Conversation } from '~/types/api/conversation'
import type { KunActor } from '~/constants/role'

// 会话的两端按 id 升序存成 (user_a_id, user_b_id), @@unique 靠这个顺序让一对用户只有一行;
// 库里由迁移 0028 的 user_conversation_ends_ordered 兜底 (违例是 500, 所以这里先拒)。
// 两端相同返回 null
export const toConversationEnds = (
  uid: number,
  targetUserId: number
): { user_a_id: number; user_b_id: number } | null => {
  if (uid === targetUserId) {
    return null
  }
  return uid < targetUserId
    ? { user_a_id: uid, user_b_id: targetUserId }
    : { user_a_id: targetUserId, user_b_id: uid }
}

export const getConversations = async (
  input: z.infer<typeof getConversationsSchema>,
  uid: number
) => {
  const joined = prisma.orm.public.user_conversation.where((conversation) =>
    or(conversation.user_a_id.eq(uid), conversation.user_b_id.eq(uid))
  )

  const [data, total] = await Promise.all([
    joined
      .include('user_a', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .include('user_b', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .include('messages', (message) =>
        message
          .where({ is_deleted: false })
          .select('content')
          .orderBy([
            (message) => message.created.desc(),
            (message) => message.id.desc()
          ])
          .limit(1)
      )
      .with(
        kunPageSlice(input, [{ last_message_time: 'desc' }, { id: 'desc' }])
      )
      .all(),
    kunCount(joined)
  ])

  const conversations: Conversation[] = data.map((conv) => ({
    id: conv.id,
    otherUser: conv.user_a_id === uid ? conv.user_b : conv.user_a,
    lastMessage: conv.messages[0]?.content || '',
    lastMessageTime: toKunIsoDate(conv.last_message_time),
    unreadCount:
      conv.user_a_id === uid
        ? conv.user_a_unread_count
        : conv.user_b_unread_count
  }))

  return { conversations, total }
}

export const checkConversation = async (
  input: z.infer<typeof createConversationSchema>,
  actor: KunActor
) => {
  const { uid } = actor
  const { targetUserId } = input

  const ends = toConversationEnds(uid, targetUserId)
  if (!ends) {
    return { error: '不能和自己创建会话' }
  }

  const [currentUser, targetUser] = await Promise.all([
    prisma.orm.public.user.where({ id: uid }).select('moemoepoint').first(),
    prisma.orm.public.user
      .where({ id: targetUserId })
      .select('id', 'name', 'allow_private_message')
      .first()
  ])

  if (!currentUser) {
    return { error: '用户不存在' }
  }
  if (!targetUser) {
    return { error: '目标用户不存在' }
  }

  const conversation = await prisma.orm.public.user_conversation
    .where(ends)
    .select('id')
    .first()

  if (conversation) {
    return {
      exists: true,
      conversationId: conversation.id,
      needsPayment: false,
      targetUserName: targetUser.name
    }
  }

  if (!targetUser.allow_private_message) {
    return { error: '对方已关闭私信功能' }
  }

  const isPrivileged = can(actor, 'message.skipPointsGate')
  if (!isPrivileged && !meetsPointGate('conversation', currentUser)) {
    return { error: POINT_GATE_MESSAGE.conversation }
  }

  return {
    exists: false,
    needsPayment: !isPrivileged,
    cost: POINT_RULES.conversation.cost,
    currentPoints: currentUser.moemoepoint,
    targetUserName: targetUser.name
  }
}

export const getOrCreateConversation = async (
  input: z.infer<typeof createConversationSchema>,
  actor: KunActor
) => {
  const { uid } = actor
  const { targetUserId } = input

  const ends = toConversationEnds(uid, targetUserId)
  if (!ends) {
    return '不能和自己创建会话'
  }

  const [currentUser, targetUser] = await Promise.all([
    prisma.orm.public.user.where({ id: uid }).select('moemoepoint').first(),
    prisma.orm.public.user
      .where({ id: targetUserId })
      .select('id', 'allow_private_message')
      .first()
  ])

  if (!currentUser) {
    return '用户不存在'
  }
  if (!targetUser) {
    return '目标用户不存在'
  }

  const findConversation = () =>
    prisma.orm.public.user_conversation.where(ends).select('id').first()

  // 对同一目标的两个并发请求都会通过下面那次查询, 落败者撞唯一索引.
  // 扣费与 create 在同一个事务里, 落败者整条回滚不会白扣分, 这里只是把未捕获的
  // 500 收敛成字符串/正常返回. isNew 必须为 false: 本次请求没有扣费, 客户端据此
  // 决定是否弹「已消耗 N 萌萌点」
  const recoverDuplicate = async (error: unknown) => {
    if (kunViolationOf(error) !== 'unique') {
      throw error
    }
    const existing = await findConversation()
    if (!existing) {
      throw error
    }
    return { conversationId: existing.id, isNew: false }
  }

  const conversation = await findConversation()
  if (conversation) {
    return { conversationId: conversation.id, isNew: false }
  }

  if (!targetUser.allow_private_message) {
    return '对方已关闭私信功能'
  }

  const isPrivileged = can(actor, 'message.skipPointsGate')
  if (isPrivileged) {
    try {
      const created = await prisma.orm.public.user_conversation.create(ends)
      return { conversationId: created.id, isNew: true }
    } catch (error) {
      return recoverDuplicate(error)
    }
  }

  const insufficient = POINT_GATE_MESSAGE.conversation
  if (!meetsPointGate('conversation', currentUser)) {
    return insufficient
  }

  let created: { id: number } | string
  try {
    // 扣费是条件更新 (CAS), 余额守卫在 WHERE 里. 上面那次读取自事务之外, 只是省一次
    // 往返的快速失败, 不是安全边界; 并发请求读到同一份快照会一起通过它, 各扣一次把
    // 余额扣成负数 (唯一索引只约束同一对用户, 对 N 个不同目标并发不设防)
    created = await kunTx('conversation.create', async ({ tx, fail }) => {
      if (!(await spendOnConversation(tx, uid))) {
        fail(insufficient)
      }

      return tx.orm.public.user_conversation.create(ends)
    })
  } catch (error) {
    return recoverDuplicate(error)
  }

  if (typeof created === 'string') {
    // CAS 落空不只有余额不足一种成因: 余额在 20~29 时与同目标并发, 赢家扣费后
    // 落败者 EPQ 重求值落空, 走不到 create 撞唯一索引, recoverDuplicate 不可达,
    // 而此刻会话已由赢家建好, 必须回读而不是报「萌萌点不足」. isNew 为 false
    // 的理由同 recoverDuplicate: 本次请求没有扣费
    const existing = await findConversation()
    if (existing) {
      return { conversationId: existing.id, isNew: false }
    }
    return insufficient
  }

  // 失效必须留在 catch 之外: 它失败时钱已经扣了, 该以 500 逃逸, 不能被
  // recoverDuplicate 当成撞唯一索引处理
  await invalidateUserSession(uid)
  return { conversationId: created.id, isNew: true }
}
