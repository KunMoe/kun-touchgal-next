import { SITEMAP_CACHE_DURATION } from '~/config/cache'
import { getAllPosts } from '~/lib/mdx/getPosts'
import { prisma } from '~/prisma/index'
import { PUBLIC_VISIBILITY, toGameWhere } from '~/server/viewer/gameVisibility'
import { buildKunSitemap } from './entries'
import type { MetadataRoute } from 'next'

const loadKunSitemap = async () => {
  // 站点地图只收游客能看到的内容, 与游客打开详情页、会社页时的视角是同一个
  const visibleGame = toGameWhere(PUBLIC_VISIBILITY)
  const [games, companies] = await Promise.all([
    prisma.orm.public.game
      .where(visibleGame)
      .select('unique_id', 'resource_update_time')
      .all(),
    // 名下没有游客可见作品的会社不提交: 它的页面回 200, 列表却是空的, 可能被搜索引擎当成 soft 404
    prisma.orm.public.game_company
      .where((company) =>
        company.game_relations.some((link) => link.game.some(visibleGame))
      )
      .select('id')
      .all()
  ])

  return buildKunSitemap({
    games: games.map((game) => ({
      uniqueId: game.unique_id,
      resourceUpdateTime: game.resource_update_time
    })),
    companyIds: companies.map((company) => company.id),
    // 读文件放在 await 之后: 若在查询发出后、await 之前同步抛错, 查询的 rejection 就没人接
    posts: getAllPosts()
  })
}

// 库里的查询可以一直不返回: 连接半开时库端的语句时限 (见 ecosystem.config.cjs) 管不到, 开发环境
// 的库也不一定设了它。记忆里存的是 promise, 不设上限的话这个进程此后的站点地图请求都跟着空等,
// 库恢复了也要等到记忆过期。到点按失败处理 (路由回 500), 下一个请求重新加载
const LOAD_TIMEOUT_MS = 30 * 1000

const withLoadTimeout = <T>(work: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('站点地图加载超时')),
        LOAD_TIMEOUT_MS
      )
    })
  ]).finally(() => clearTimeout(timer))
}

// 记的是 promise: 加载期间到达的请求共用同一次加载。过期时刻从发起加载算起,
// 加载成功后每个进程每个 TTL 至多整表扫描一次
let memo: {
  sitemap: Promise<MetadataRoute.Sitemap>
  expiresAt: number
} | null = null

export const kunGetSitemap = (): Promise<MetadataRoute.Sitemap> => {
  const now = Date.now()
  if (memo && now < memo.expiresAt) {
    return memo.sitemap
  }

  const sitemap = withLoadTimeout(loadKunSitemap())
  memo = { sitemap, expiresAt: now + SITEMAP_CACHE_DURATION * 1000 }
  // 失败 (含超时) 不记: 下一个请求重新加载; 旧的记忆在发起这次加载时已被替换, 不会被当成
  // 兜底返回。加载至多挂 LOAD_TIMEOUT_MS, 远短于 TTL, 所以失败时记忆里一定还是这一次加载。
  // 错误本身由调用方收到 (路由回 500)
  sitemap.catch(() => {
    memo = null
  })
  return sitemap
}
