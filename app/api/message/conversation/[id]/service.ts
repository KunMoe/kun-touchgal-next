import * as z from 'zod'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { invalidateUnread } from '~/server/message/unread/cache'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount, kunExisting } from '~/server/db/rows'
import { toKunIsoDate, toKunIsoDateOrNull } from '~/utils/isoDate'
import {
  getConversationMessagesSchema,
  sendPrivateMessageSchema,
  updatePrivateMessageSchema,
  deletePrivateMessageSchema
} from '~/validations/conversation'
import type { PrivateMessage } from '~/types/api/conversation'

const verifyConversationAccess = async (
  conversationId: number,
  uid: number
) => {
  const conversation = await prisma.orm.public.user_conversation
    .where({ id: conversationId })
    .include('user_a', (user) =>
      kunRequired(user.select('id', 'name', 'avatar'))
    )
    .include('user_b', (user) =>
      kunRequired(user.select('id', 'name', 'avatar'))
    )
    .first()

  if (!conversation) {
    return null
  }

  if (conversation.user_a_id !== uid && conversation.user_b_id !== uid) {
    return null
  }

  return conversation
}

export const getConversationMessages = async (
  conversationId: number,
  input: z.infer<typeof getConversationMessagesSchema>,
  uid: number
) => {
  const conversation = await verifyConversationAccess(conversationId, uid)
  if (!conversation) {
    return '会话不存在或无权访问'
  }

  const [data, total] = await Promise.all([
    prisma.orm.public.user_private_message
      .where({ conversation_id: conversationId })
      .include('sender', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(
      prisma.orm.public.user_private_message.where({
        conversation_id: conversationId
      })
    )
  ])

  const messages: PrivateMessage[] = data.map((msg) => ({
    id: msg.id,
    content: msg.is_deleted ? '' : msg.content,
    isDeleted: msg.is_deleted,
    editedAt: toKunIsoDateOrNull(msg.edited_at),
    created: toKunIsoDate(msg.created),
    sender: msg.sender
  }))

  const otherUser =
    conversation.user_a_id === uid ? conversation.user_b : conversation.user_a

  return { messages, total, otherUser }
}

export const sendMessage = async (
  conversationId: number,
  input: z.infer<typeof sendPrivateMessageSchema>,
  uid: number
) => {
  const conversation = await verifyConversationAccess(conversationId, uid)
  if (!conversation) {
    return '会话不存在或无权访问'
  }

  const { content } = input

  const isUserA = conversation.user_a_id === uid
  const recipientId = isUserA ? conversation.user_b_id : conversation.user_a_id

  // create 与递增必须同事务: 消息提交之前读方看不见, 提交时计数已经加上, 读方看得见的消息
  // 都已计数。拆成两条自动提交的语句的话, 读方可能在两条之间看见消息并清零, 递增随后才落地,
  // 留下一个没有新消息的角标
  const message = await kunTx('message.send', async ({ tx }) => {
    const created = await tx.orm.public.user_private_message.create({
      conversation_id: conversationId,
      sender_id: uid,
      content
    })

    kunExisting(
      await tx.orm.public.user_conversation
        .where({ id: conversationId })
        .select('id')
        .updateFirst((row, { fns }) => ({
          last_message_id: created.id,
          last_message_time: created.created,
          ...(isUserA
            ? { user_b_unread_count: fns.add(row.user_b_unread_count, 1) }
            : { user_a_unread_count: fns.add(row.user_a_unread_count, 1) })
        }))
    )

    return created
  })
  if (typeof message === 'string') {
    return message
  }

  await invalidateUnread(recipientId).catch(() => undefined)

  return {
    id: message.id,
    content: message.content,
    created: toKunIsoDate(message.created)
  }
}

export const updateMessage = async (
  conversationId: number,
  input: z.infer<typeof updatePrivateMessageSchema>,
  uid: number
) => {
  const conversation = await verifyConversationAccess(conversationId, uid)
  if (!conversation) {
    return '会话不存在或无权访问'
  }

  const { messageId, content } = input

  const message = await prisma.orm.public.user_private_message
    .where({ id: messageId })
    .first()

  if (!message) {
    return '消息不存在'
  }

  if (message.conversation_id !== conversationId) {
    return '消息不属于当前会话'
  }

  if (message.sender_id !== uid) {
    return '只能编辑自己的消息'
  }

  if (message.is_deleted) {
    return '无法编辑已删除的消息'
  }

  // 回写入的这个时刻 (与读回的列值相同): 列可空, 读回的值在类型上也可空, 编辑框却要拿它当编辑时间
  const editedAt = new Date()
  const updated = kunExisting(
    await prisma.orm.public.user_private_message
      .where({ id: messageId })
      .updateFirst({ content, edited_at: editedAt })
  )

  return {
    id: updated.id,
    content: updated.content,
    editedAt: toKunIsoDate(editedAt)
  }
}

export const deleteMessage = async (
  conversationId: number,
  input: z.infer<typeof deletePrivateMessageSchema>,
  uid: number
) => {
  const conversation = await verifyConversationAccess(conversationId, uid)
  if (!conversation) {
    return '会话不存在或无权访问'
  }

  const { messageId } = input

  const message = await prisma.orm.public.user_private_message
    .where({ id: messageId })
    .first()

  if (!message) {
    return '消息不存在'
  }

  if (message.conversation_id !== conversationId) {
    return '消息不属于当前会话'
  }

  if (message.sender_id !== uid) {
    return '只能删除自己的消息'
  }

  kunExisting(
    await prisma.orm.public.user_private_message
      .where({ id: messageId })
      .select('id')
      .updateFirst({ is_deleted: true })
  )

  return {}
}

export const deleteConversation = async (
  conversationId: number,
  uid: number
) => {
  const conversation = await verifyConversationAccess(conversationId, uid)
  if (!conversation) {
    return '会话不存在或无权访问'
  }

  kunExisting(
    await prisma.orm.public.user_conversation
      .where({ id: conversationId })
      .select('id')
      .deleteFirst()
  )

  return {}
}
