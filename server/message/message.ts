import { prisma } from '~/prisma/index'
import type { KunTx } from '~/prisma/index'
import type { CreateMessageType } from '~/types/api/message'

type MessageClient = KunTx

export const createMessage = async (
  data: CreateMessageType,
  db: MessageClient = prisma
) => {
  const message = await db.orm.public.user_message.create(data)
  return message
}

export const createDedupMessage = async (
  data: CreateMessageType,
  db: MessageClient = prisma
) => {
  const { sender_id, recipient_id, ...content } = data
  const duplicatedMessage = await db.orm.public.user_message
    .where(content)
    // 没给的一方不作条件
    .where(sender_id === undefined ? {} : { sender_id })
    .where(recipient_id === undefined ? {} : { recipient_id })
    .select('id')
    .first()
  if (duplicatedMessage) {
    return
  }

  const message = createMessage(data, db)

  return message
}
