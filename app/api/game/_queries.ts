import { prisma } from '~/prisma/index'

const gameUserSelect = {
  id: true,
  name: true,
  avatar: true
} as const

const gameAliasSelect = {
  name: true
} as const

const gameTagNameSelect = {
  tag: {
    select: {
      name: true
    }
  }
} as const

const gameTagDetailSelect = {
  tag: {
    select: {
      id: true,
      name: true,
      count: true,
      alias: true
    }
  }
} as const

const gameCompanyDetailSelect = {
  company: {
    select: {
      id: true,
      name: true,
      count: true,
      alias: true
    }
  }
} as const

// 共享缓存的准入: gameId 由客户端任取, 不存在的作品不进缓存, 否则每个编造的 id 都铸出新键
export const isExistingGame = async (gameId: number) => {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { id: true }
  })
  return game !== null
}

export const getGameSummaryByUniqueId = async (uniqueId: string) =>
  prisma.game.findUnique({
    where: { unique_id: uniqueId },
    include: {
      user: {
        select: gameUserSelect
      },
      tag: {
        select: gameTagNameSelect
      },
      alias: {
        select: gameAliasSelect
      },
      rating_stat: true
    }
  })

export const getGameIntroductionContentByUniqueId = async (uniqueId: string) =>
  prisma.game.findUnique({
    where: { unique_id: uniqueId },
    include: {
      alias: {
        select: gameAliasSelect
      },
      tag: {
        select: gameTagDetailSelect
      },
      company: {
        select: gameCompanyDetailSelect
      }
    }
  })

export const getGamePageContentByUniqueId = async (uniqueId: string) =>
  prisma.game.findUnique({
    where: { unique_id: uniqueId },
    include: {
      user: {
        select: gameUserSelect
      },
      tag: {
        select: gameTagDetailSelect
      },
      company: {
        select: gameCompanyDetailSelect
      },
      alias: {
        select: gameAliasSelect
      },
      rating_stat: true
    }
  })

// 关联编辑写入后回传的权威列表: 与详情页的 intro.tag / intro.company 同一份字段
export const getGameTagItems = async (gameId: number) =>
  (
    await prisma.game_tag_relation.findMany({
      where: { game_id: gameId },
      select: gameTagDetailSelect
    })
  ).map((relation) => relation.tag)

export const getGameCompanyItems = async (gameId: number) =>
  (
    await prisma.game_company_relation.findMany({
      where: { game_id: gameId },
      select: gameCompanyDetailSelect
    })
  ).map((relation) => relation.company)
