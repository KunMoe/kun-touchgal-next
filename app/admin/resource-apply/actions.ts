import 'server-only'

import * as z from 'zod'
import { adminPaginationSchema } from '~/validations/admin'
import { getPatchResourceApply } from '~/app/api/admin/resource-apply/get'
import { parseSuperAdminAction } from '~/utils/actions/parseSuperAdminAction'

export const kunGetActions = async (
  params: z.infer<typeof adminPaginationSchema>
) => {
  const input = await parseSuperAdminAction(adminPaginationSchema, params)
  if (typeof input === 'string') {
    return input
  }

  const response = await getPatchResourceApply(input)
  return response
}
