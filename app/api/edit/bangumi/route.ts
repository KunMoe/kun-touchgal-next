import { NextResponse } from 'next/server'
import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { getBangumiSnapshot } from '~/server/integrations/bangumi'
import { integrationFailureMessage } from '~/server/integrations/core'

const bangumiSchema = z.object({
  bangumiId: z.string().regex(/^\d+$/, 'Bangumi ID 必须为纯数字')
})

export const POST = kunRoute.post({
  auth: 'user',
  input: bangumiSchema,
  abuse: ['external.fetch', 'upstream.bangumi'],
  handler: async ({ input }) => {
    try {
      const snapshot = await getBangumiSnapshot(Number(input.bangumiId))
      return NextResponse.json(snapshot ?? '未找到对应的 Bangumi 条目')
    } catch (error) {
      return NextResponse.json(integrationFailureMessage(error))
    }
  }
})
