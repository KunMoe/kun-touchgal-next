import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getMessageSchema } from '~/validations/message'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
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
    prisma.orm.public.user_message
      .where(where)
      .include('sender', (user) => user.select('id', 'name', 'avatar'))
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(prisma.orm.public.user_message.where(where))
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
