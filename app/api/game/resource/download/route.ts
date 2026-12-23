import * as z from 'zod'
import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { getRemoteIp } from '~/lib/http/getRemoteIp'
import { delKv, setKvIfAbsent } from '~/lib/redis'
import { DOWNLOAD_DEDUP_CACHE_DURATION } from '~/config/cache'
import { updateGameResourceStatsSchema } from '~/validations/game'
import { kunTx } from '~/server/db/tx'
import { recordKunChanges } from '~/server/cache/publish'

const downloadStats = async (
  input: z.infer<typeof updateGameResourceStatsSchema>,
  dedupKey: string
) => {
  const failure = await kunTx('resource.download', async (ctx) => {
    const { tx, fail } = ctx
    // 校验 link → resource → game 是完整的一条链, 杜绝用任意三元组交叉刷计数
    const link = await tx.game_resource_link.findUnique({
      where: { id: input.linkId },
      select: {
        resource_id: true,
        resource: { select: { game_id: true } }
      }
    })
    if (
      !link ||
      link.resource_id !== input.resourceId ||
      link.resource.game_id !== input.gameId
    ) {
      fail('资源不存在')
    }

    // 资源行 → 链接行 → game 行 (LOCK_PROTOCOL 规则 C、S、P)。game 行放在最后: 先写它的话,
    // 与锁着资源行再去改 game 行的路径 (资源编辑、删除、迁移、删游戏) 互等
    await tx.game_resource.update({
      where: { id: input.resourceId },
      data: { download: { increment: 1 } }
    })

    await tx.game_resource_link.update({
      where: { id: input.linkId },
      data: { download: { increment: 1 } }
    })

    await tx.game.update({
      where: { id: input.gameId },
      data: { download: { increment: 1 } }
    })
    recordKunChanges(ctx, [
      { kind: 'resourceReaction', gameId: input.gameId, reaction: 'download' }
    ])
  })

  if (typeof failure === 'string') {
    // 三元组不成立: 释放去重槽, 避免毒化该 (身份, 链接) 后续的合法计数
    await delKv(dedupKey)
    return failure
  }

  return {}
}

export const PUT = kunRoute.put({
  auth: 'optional',
  input: updateGameResourceStatsSchema,
  handler: async ({ req, input, actor: payload }) => {
    // 匿名可计数: 已登录用 uid, 否则回退到 IP; 二者命名空间隔离防碰撞
    const identity = payload?.uid
      ? `u:${payload.uid}`
      : `ip:${getRemoteIp(req.headers) || 'unknown'}`
    const dedupKey = `download:dedup:${identity}:${input.linkId}`

    const fresh = await setKvIfAbsent(
      dedupKey,
      '1',
      DOWNLOAD_DEDUP_CACHE_DURATION
    )
    if (!fresh) {
      // 窗口内重复请求: 直接成功返回, 不查库、不自增、不失效缓存
      return NextResponse.json({})
    }

    const response = await downloadStats(input, dedupKey)
    return NextResponse.json(response)
  }
})
