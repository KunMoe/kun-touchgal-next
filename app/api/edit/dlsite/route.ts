import { NextResponse } from 'next/server'
import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { integrationFailureMessage } from '~/server/integrations/core'
import { getDlsiteSnapshot } from '~/server/integrations/dlsite'

const dlsiteSchema = z.object({
  code: z.string().regex(/^(RJ|VJ)\d+$/i, 'DLSite Code 格式不正确')
})

export const POST = kunRoute.post({
  auth: 'user',
  input: dlsiteSchema,
  abuse: ['external.fetch', 'upstream.dlsite'],
  handler: async ({ input }) => {
    try {
      const snapshot = await getDlsiteSnapshot(input.code)
      return NextResponse.json(snapshot ?? '未找到对应的 DLSite 数据')
    } catch (error) {
      return NextResponse.json(integrationFailureMessage(error))
    }
  }
})
