import { kunModels, kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { toTermItem } from '~/server/term/item'

const gameUserSelect = kunModels.user.fragment((users) =>
  users.select('id', 'name', 'avatar')
)

const gameAliasSelect = kunModels.game_alias.fragment((aliases) =>
  aliases.select('name')
)

// 与 server/storage/gameScreenshot.ts 的 listGameScreenshots 同一份字段与顺序
const gameScreenshotSelect = kunModels.game_screenshot.fragment((screenshots) =>
  screenshots.select('id', 'url').orderBy((screenshot) => screenshot.id.asc())
)

const gameTagNameSelect = kunModels.game_tag_relation.fragment((links) =>
  links.select('id').include('tag', (tag) => kunRequired(tag.select('name')))
)

const gameTagDetailSelect = kunModels.game_tag_relation.fragment((links) =>
  links
    .select('id')
    .include('tag', (tag) =>
      kunRequired(tag.select('id', 'name', 'count', 'alias'))
    )
)

const gameCompanyDetailSelect = kunModels.game_company_relation.fragment(
  (links) =>
    links
      .select('id')
      .include('company', (company) =>
        kunRequired(company.select('id', 'name', 'count', 'alias'))
      )
)

// 共享缓存的准入: gameId 由客户端任取, 不存在的作品不进缓存, 否则每个编造的 id 都铸出新键
export const isExistingGame = async (gameId: number) => {
  const game = await prisma.orm.public.game
    .where({ id: gameId })
    .select('id')
    .first()
  return game !== null
}

export const getGameSummaryByUniqueId = async (uniqueId: string) =>
  prisma.orm.public.game
    .where({ unique_id: uniqueId })
    .include('user', (user) => kunRequired(user.with(gameUserSelect)))
    .include('tag', gameTagNameSelect)
    .include('alias', gameAliasSelect)
    .include('rating_stat')
    .first()

export const getGamePageContentByUniqueId = async (uniqueId: string) =>
  prisma.orm.public.game
    .where({ unique_id: uniqueId })
    .include('user', (user) => kunRequired(user.with(gameUserSelect)))
    .include('tag', gameTagDetailSelect)
    .include('company', gameCompanyDetailSelect)
    .include('alias', gameAliasSelect)
    .include('screenshot', gameScreenshotSelect)
    .include('rating_stat')
    .first()

// 关联编辑写入后回传的权威列表: 与详情页的 intro.tag / intro.company 同一份字段
export const getGameTagItems = async (gameId: number) =>
  (
    await prisma.orm.public.game_tag_relation
      .where({ game_id: gameId })
      .with(gameTagDetailSelect)
      .all()
  ).map((relation) => toTermItem(relation.tag))

export const getGameCompanyItems = async (gameId: number) =>
  (
    await prisma.orm.public.game_company_relation
      .where({ game_id: gameId })
      .with(gameCompanyDetailSelect)
      .all()
  ).map((relation) => toTermItem(relation.company))
