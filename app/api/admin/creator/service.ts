import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { adminPaginationSchema } from '~/validations/admin'
import { kunPageSlice } from '~/server/db/offsetPage'
import type { AdminCreator } from '~/types/api/admin'

export const getAdminCreator = async (
  input: z.infer<typeof adminPaginationSchema>
) => {
  const [data, total] = await Promise.all([
    prisma.user_message.findMany({
      where: { type: 'apply', sender_id: { not: null } },
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]),
      include: {
        sender: {
          include: {
            _count: {
              select: {
                patch_resource: true
              }
            }
          }
        }
      }
    }),
    prisma.user_message.count({
      where: { type: 'apply', sender_id: { not: null } }
    })
  ])

  const creators: AdminCreator[] = data.map((creator) => ({
    id: creator.id,
    content: creator.content,
    status: creator.status,
    sender: {
      id: creator.sender!.id,
      name: creator.sender!.name,
      avatar: creator.sender!.avatar
    },
    patchResourceCount: creator.sender?._count.patch_resource ?? 0,
    created: creator.created
  }))

  return { creators, total }
}
