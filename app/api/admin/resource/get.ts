import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { adminResourcePaginationSchema } from '~/validations/admin'
import {
  toPatchWhere,
  type ContentLimit
} from '~/server/viewer/patchVisibility'
import {
  adminResourceInclude,
  toAdminResource
} from '~/app/api/patch/resource/_dto'

export const getPatchResource = async (
  input: z.infer<typeof adminResourcePaginationSchema>,
  contentLimit: ContentLimit | null
) => {
  const { page, limit, search, searchType, userId, resourceId } = input
  const offset = (page - 1) * limit

  const searchFilter = search
    ? searchType === 'info'
      ? {
          OR: [
            {
              name: {
                contains: search,
                mode: 'insensitive' as const
              }
            },
            {
              note: {
                contains: search,
                mode: 'insensitive' as const
              }
            }
          ]
        }
      : {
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
    : {}

  const where = {
    ...searchFilter,
    ...(resourceId ? { id: resourceId } : {}),
    ...(userId ? { user_id: userId } : {}),
    // 后台列表只按分级过滤, 不套用屏蔽标签
    patch: toPatchWhere({ contentLimit, blockedTagIds: [] })
  }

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
