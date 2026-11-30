import { NextResponse } from 'next/server'
import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { integrationFailureMessage } from '~/server/integrations/core'
import { getVndbSnapshot } from '~/server/integrations/vndb'

const detailsSchema = z.object({
  vndbId: z.string().regex(/^v\d+$/i, 'VNDB ID 格式不正确')
})

export const POST = kunRoute.post({
  auth: 'user',
  input: detailsSchema,
  abuse: ['external.fetch', 'upstream.vndb'],
  handler: async ({ input }) => {
    try {
      const snapshot = await getVndbSnapshot(input.vndbId.toLowerCase())
      return NextResponse.json(snapshot ?? '未找到对应的 VNDB 条目')
    } catch (error) {
      return NextResponse.json(integrationFailureMessage(error))
    }
  }
})
