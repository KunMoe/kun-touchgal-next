import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { adminResourceApplyPaginationSchema } from '~/validations/admin'
import { kunPageSlice } from '~/server/db/offsetPage'
import {
  adminResourceInclude,
  toAdminResource
} from '~/app/api/patch/resource/_dto'
import { RESOURCE_STATUS } from '~/constants/contentStatus'

export const getPatchResourceApply = async (
  input: z.infer<typeof adminResourceApplyPaginationSchema>
) => {
  const { search } = input

  const whereBase = {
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
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]),
      include: adminResourceInclude
    }),
    prisma.patch_resource.count({ where })
  ])

  const resources = data.map(toAdminResource)

  return { resources, total }
}
