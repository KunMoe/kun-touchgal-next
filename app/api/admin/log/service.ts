import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { adminPaginationSchema } from '~/validations/admin'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import type { AdminLog } from '~/types/api/admin'

export const getLog = async (input: z.infer<typeof adminPaginationSchema>) => {
  const [data, total] = await Promise.all([
    prisma.admin_log.findMany({
      // 只按主键排 (#96): 日志只追加, 主键就是写入序; created 由应用侧按毫秒打点, 同毫秒的行会并列
      ...kunPageSlice(input, [{ id: 'desc' }]),
      include: {
        user: {
          select: {
            id: true,
            name: true,
            avatar: true
          }
        }
      }
    }),
    prisma.admin_log.count()
  ])

  const logs: AdminLog[] = data.map((log) => ({
    id: log.id,
    type: log.type,
    user: log.user,
    actorName: log.actor_name,
    content: log.content,
    created: toKunIsoDate(log.created)
  }))

  return { logs, total }
}
