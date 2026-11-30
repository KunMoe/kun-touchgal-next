import { NextResponse } from 'next/server'
import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { integrationFailureMessage } from '~/server/integrations/core'
import { getSteamSnapshot } from '~/server/integrations/steam'

const steamSchema = z.object({
  steamId: z.string().regex(/^\d+$/, 'Steam ID 必须为纯数字')
})

export const POST = kunRoute.post({
  auth: 'user',
  input: steamSchema,
  abuse: ['external.fetch', 'upstream.steam'],
  handler: async ({ input }) => {
    try {
      const snapshot = await getSteamSnapshot(Number(input.steamId))
      if (!snapshot) {
        return NextResponse.json('未找到对应的 Steam 游戏')
      }
      // 名称为空时不导入 (站长 11-30 裁定不只导入标签与会社), 但要与「没有这个游戏」分开说
      if (!snapshot.name) {
        return NextResponse.json('Steam 数据不完整 (名称为空)')
      }
      return NextResponse.json(snapshot)
    } catch (error) {
      return NextResponse.json(integrationFailureMessage(error))
    }
  }
})
