import { NextResponse } from 'next/server'
import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { integrationFailureMessage } from '~/server/integrations/core'
import { getVndbRelease } from '~/server/integrations/vndb'

const relationSchema = z.object({
  relationId: z.string().regex(/^r\d+$/i, 'Relation ID 格式不正确')
})

export const POST = kunRoute.post({
  auth: 'user',
  input: relationSchema,
  abuse: ['external.fetch', 'upstream.vndb'],
  handler: async ({ input }) => {
    try {
      const release = await getVndbRelease(input.relationId.toLowerCase())
      if (!release) {
        return NextResponse.json('未找到对应的 VNDB Release')
      }
      if (!release.vndbId) {
        return NextResponse.json('未能找到关联的 VN ID')
      }
      // 再写一遍 vndbId: 让出参的类型带上上面这条判断 (客户端拿它去查重、抓详情)
      return NextResponse.json({ ...release, vndbId: release.vndbId })
    } catch (error) {
      return NextResponse.json(integrationFailureMessage(error))
    }
  }
})
