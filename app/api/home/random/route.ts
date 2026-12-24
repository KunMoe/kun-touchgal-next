import { prisma } from '~/prisma/index'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { viewerContextFromRequest } from '~/server/viewer/fromRequest'
import { toGameWhere } from '~/server/viewer/gameVisibility'
import { kunOffsetSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import type { KunFilter } from '~/prisma/builder'

const getRandomUniqueId = async (visibilityWhere: KunFilter<'game'>) => {
  const visible = prisma.orm.public.game.where(visibilityWhere)
  const count = await kunCount(visible)
  if (count === 0) {
    return '未查询到文章'
  }

  // 只取 id 使 OFFSET 走 (content_limit, id) 索引的 Index Only Scan;
  // 直接取 unique_id 会对被跳过的行逐行回表, 退化为全表扫描 + 排序
  const [randomGame] = await visible
    .select('id')
    .with(kunOffsetSlice(Math.floor(Math.random() * count), 1, [{ id: 'asc' }]))
    .all()
  const found = randomGame
    ? await prisma.orm.public.game
        .where({ id: randomGame.id })
        .select('unique_id')
        .first()
    : null
  const game =
    found ??
    (await visible
      .select('unique_id')
      .orderBy((game) => game.id.asc())
      .first())

  return game ? { uniqueId: game.unique_id } : '未查询到文章'
}

export const GET = kunRoute.get({
  auth: 'optional',
  handler: async ({ req }) => {
    const visibility = await viewerContextFromRequest(req).visibility()

    return getRandomUniqueId(toGameWhere(visibility))
  }
})
