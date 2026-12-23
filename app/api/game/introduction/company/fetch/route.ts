import { NextResponse } from 'next/server'
import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { integrationFailureMessage } from '~/server/integrations/core'
import { prisma } from '~/prisma/index'
import { gatherAndEnsureGameCompanies } from '../_gatherCompanies'
import { invalidateCompanyListCache } from '~/server/company/cache'
import { invalidateGameRelationCaches } from '~/app/api/game/introduction/_relationRoute'
import { queueSearchSync } from '~/server/search/sync'

const fetchCompanySchema = z.object({
  gameId: kunId('游戏 ID')
})

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'company.manage',
  legacyDeny: { forbidden: '您没有权限执行此操作' },
  input: fetchCompanySchema,
  handler: async ({ input, actor }) => {
    const game = await prisma.game.findUnique({
      where: { id: input.gameId },
      select: {
        unique_id: true,
        vndb_id: true,
        bangumi_id: true,
        steam_id: true,
        dlsite_code: true
      }
    })

    if (!game) {
      return NextResponse.json('未找到对应的游戏')
    }

    if (
      !game.vndb_id &&
      !game.bangumi_id &&
      !game.steam_id &&
      !game.dlsite_code
    ) {
      return NextResponse.json('该游戏没有关联任何外部来源')
    }

    const result = await gatherAndEnsureGameCompanies(
      input.gameId,
      {
        vndbId: game.vndb_id,
        bangumiId: game.bangumi_id,
        steamId: game.steam_id,
        dlsiteCode: game.dlsite_code
      },
      actor.uid
    )

    // 有来源没拿到结果时逐个说明 (文案与编辑页抓取同出 integrationFailureMessage): 来源故障、凭据
    // 不对与「确实没有会社」不是一回事, 该怎么处理也不一样
    const failureText = result.failures
      .map(integrationFailureMessage)
      .join('; ')
    if (result.fetched === 0) {
      return NextResponse.json(
        failureText
          ? `未能获取到会社信息: ${failureText}`
          : '未能从外部来源获取到会社信息'
      )
    }

    // 非事务多步写入为尽力而为语义（与旧 vndb 路径一致），崩溃窗口由每日对账兜底
    if (result.changed) {
      await invalidateGameRelationCaches(
        game.unique_id,
        invalidateCompanyListCache
      )
      // 此处的抓取写入不在事务内入队, 故必须用会 upsert 的 queueSearchSync
      queueSearchSync(input.gameId)
    }

    const companies = await prisma.game_company.findMany({
      where: {
        game_relations: {
          some: { game_id: input.gameId }
        }
      },
      select: {
        id: true,
        name: true,
        count: true,
        alias: true
      }
    })

    return NextResponse.json({
      message: failureText
        ? `成功关联 ${companies.length} 个会社 (${failureText})`
        : `成功关联 ${companies.length} 个会社`,
      companies
    })
  }
})
