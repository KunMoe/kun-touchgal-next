import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { adminResourceApplyPaginationSchema } from '~/validations/admin'
import {
  toPatchWhere,
  type ContentLimit
} from '~/server/viewer/patchVisibility'
import {
  adminResourceInclude,
  toAdminResource
} from '~/app/api/patch/resource/_dto'
import { RESOURCE_STATUS } from '~/constants/contentStatus'

export const getPatchResourceApply = async (
  input: z.infer<typeof adminResourceApplyPaginationSchema>,
  contentLimit: ContentLimit | null
) => {
  const { page, limit, search } = input
  const offset = (page - 1) * limit

  const whereBase = {
    // 后台列表只按分级过滤, 不套用屏蔽标签
    patch: toPatchWhere({ contentLimit, blockedTagIds: [] }),
    status: RESOURCE_STATUS.awaitingApproval
  } as const

  const where = search
    ? {
        ...whereBase,
        links: {
          some: {
            OR: [
              {
                content: {
                  contains: search,
                  mode: 'insensitive' as const
                }
              },
              {
                hash: {
                  contains: search,
                  mode: 'insensitive' as const
                }
              }
            ]
          }
        }
      }
    : whereBase

  const [data, total] = await Promise.all([
    prisma.patch_resource.findMany({
      where,
      take: limit,
      skip: offset,
      orderBy: { created: 'desc' },
      include: adminResourceInclude
    }),
    prisma.patch_resource.count({ where })
  ])

  const resources = data.map(toAdminResource)

  return { resources, total }
}
