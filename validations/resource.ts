import * as z from 'zod'
import { RESOURCE_LIST_PAGE_SIZE } from '~/constants/resource'
import { kunLimit, kunPage } from './primitives'

export const resourceSchema = z.object({
  sortField: z.union([
    z.literal('created'),
    z.literal('download'),
    z.literal('like')
  ]),
  sortOrder: z.union([z.literal('asc'), z.literal('desc')]),
  page: kunPage(),
  limit: kunLimit(RESOURCE_LIST_PAGE_SIZE)
})
