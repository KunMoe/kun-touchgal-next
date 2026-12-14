import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getMessageSchema } from '~/validations/message'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import type { Message } from '~/types/api/message'

export const getMessage = async (
  input: z.infer<typeof getMessageSchema>,
  uid: number
) => {
  const { type } = input

  const where = type
    ? { recipient_id: uid, type }
    : {
        recipient_id: uid
        // type: { in: ['like', 'favorite', 'comment', 'pr'] }
      }

  const [data, total] = await Promise.all([
    prisma.user_message.findMany({
      where,
      include: {
        sender: {
          select: {
            id: true,
            name: true,
            avatar: true
          }
        }
      },
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
    }),
    prisma.user_message.count({ where })
  ])

  const messages: Message[] = data.map((msg) => ({
    id: msg.id,
    type: msg.type,
    content: msg.content,
    status: msg.status,
    link: msg.link,
    created: toKunIsoDate(msg.created),
    sender: msg.sender
  }))

  return { messages, total }
}
