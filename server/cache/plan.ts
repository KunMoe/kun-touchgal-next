import {
  COMMENT_CACHE_DURATION,
  GALGAME_LIST_CACHE_DURATION,
  HOME_CACHE_DURATION,
  GAME_CACHE_DURATION,
  GAME_INTRODUCTION_CACHE_DURATION,
  GAME_RESOURCE_DETAIL_CACHE_DURATION,
  RESOURCE_LIST_CACHE_DURATION
} from '~/config/cache'
import {
  COMMENT_STATUS,
  RATING_STATUS,
  RESOURCE_STATUS
} from '~/constants/contentStatus'
import type { ResourceStatus } from '~/constants/contentStatus'
import type { KunChange, KunResourceState } from './changes'

// 「哪次写入改到了哪个共享缓存内嵌的字段」的唯一一份知识: 领域变更 → 提交后要失效的缓存。
// 纯函数, 不做 I/O; 执行在 publish.ts。各缓存装的都是公开基线, 所以内容行的规则只看它是否
// 进出公开集。新增写路径只需回答「改了哪个实体、前后是什么状态」, 不要在处理器里再推一遍。

export type KunCacheTarget =
  // 评论分页 (server/game/comment/cache.ts), 按 game 分片
  | { cache: 'commentPage'; gameId: number }
  // 游戏详情两键 game:<uniqueId> 与 game:introduction:* (server/game/cache.ts)。
  // 知道 uniqueId 时直接删键; 不知道时按 id 回库查 (被删的 game 查不到, 所以删除必须带上)
  | { cache: 'gameContent'; gameId: number; uniqueId?: string }
  // 资源详情 (server/game/resource/cache.ts), 装该 game 下 status=0 的全部 section
  | { cache: 'resourceDetail'; gameId: number }
  // 资源列表 (server/resource/cache.ts), 只列 section=patch 的公开资源
  | { cache: 'resourceList' }
  // 作者的待审标记 (server/resource/pendingResourceCache.ts)
  | { cache: 'pendingResource'; uid: number }
  // 标签列表与会社列表 (内嵌触发器维护的作品数)
  | { cache: 'tagList' }
  | { cache: 'companyList' }

const isAwaitingVerdict = (status: ResourceStatus | undefined) =>
  status === RESOURCE_STATUS.awaitingApproval ||
  status === RESOURCE_STATUS.pending

// 资源闸门, 全仓只此一份。详情缓存不分 section, 列表只装 section=patch; 待审标记看的是
// 「待初审或待审核」这一集合的进出, 不是某个具体状态
export const resourceTransition = (
  before: KunResourceState | null,
  after: KunResourceState | null
) => {
  const wasPublic = before?.status === RESOURCE_STATUS.public
  const isPublic = after?.status === RESOURCE_STATUS.public
  return {
    touchesPublic: wasPublic || isPublic,
    touchesListed:
      (wasPublic && before?.section === 'patch') ||
      (isPublic && after?.section === 'patch'),
    pendingFlip:
      isAwaitingVerdict(before?.status) !== isAwaitingVerdict(after?.status)
  }
}

const targetKey = (target: KunCacheTarget) => {
  switch (target.cache) {
    case 'commentPage':
    case 'gameContent':
    case 'resourceDetail':
      return `${target.cache}:${target.gameId}`
    case 'pendingResource':
      return `${target.cache}:${target.uid}`
    default:
      return target.cache
  }
}

export const planKunInvalidations = (
  changes: readonly KunChange[]
): KunCacheTarget[] => {
  const targets: KunCacheTarget[] = []
  const deletedGameIds = new Set<number>()

  for (const change of changes) {
    switch (change.kind) {
      case 'comment': {
        const wasPublic = change.before === COMMENT_STATUS.public
        const isPublic = change.after === COMMENT_STATUS.public
        // 公开评论的正文改动也要换分页里的内容
        if (wasPublic || isPublic) {
          targets.push({ cache: 'commentPage', gameId: change.gameId })
        }
        // 详情内嵌 comment_count, 资源评论不计入
        if (change.resourceId === null && wasPublic !== isPublic) {
          targets.push({ cache: 'gameContent', gameId: change.gameId })
        }
        break
      }
      case 'rating': {
        const wasPublic = change.before === RATING_STATUS.public
        const isPublic = change.after === RATING_STATUS.public
        // 详情内嵌 ratingSummary: 公开集进出, 或公开评价改了评分
        if (wasPublic !== isPublic || (wasPublic && change.scoreChanged)) {
          targets.push({ cache: 'gameContent', gameId: change.gameId })
        }
        break
      }
      case 'resource': {
        // 资源进出公开集还会改 game 的 resource_count 与 type / language / platform 聚合,
        // 这些随 recalcGameType 写进 game 行, 由执行重算的一方另报 game 变更。
        // 守卫删除只匹配隐藏或待审的行 (初审拒绝、申诉驳回), 按这里的规则自然不碰公开缓存
        const { touchesPublic, touchesListed, pendingFlip } =
          resourceTransition(change.before, change.after)
        if (touchesPublic) {
          targets.push({ cache: 'resourceDetail', gameId: change.gameId })
        }
        if (touchesListed) {
          targets.push({ cache: 'resourceList' })
        }
        if (pendingFlip) {
          targets.push({ cache: 'pendingResource', uid: change.ownerId })
        }
        break
      }
      case 'resourceReaction':
        // 资源详情内嵌两个计数, 但只失效点赞: 内嵌的下载数没有界面消费方 (卡片只渲染
        // likeCount, 列表按 sort_order 排序), 而下载是这份缓存最高频的写入。卡片若开始
        // 渲染下载数, 这里要改成两者都失效。资源列表不在这里失效: 它内嵌的下载数与按下载数 /
        // 点赞数排序时的行序只靠 TTL (见 KUN_TTL_TOLERATED)
        if (change.reaction === 'like') {
          targets.push({ cache: 'resourceDetail', gameId: change.gameId })
        }
        break
      case 'game':
        targets.push({
          cache: 'gameContent',
          gameId: change.gameId,
          uniqueId: change.uniqueId
        })
        break
      case 'gameDeleted':
        // 详情两键由 URL 里的 uniqueId 构成, 删除后仍可达, 不失效则幽灵详情页活到 TTL;
        // 级联删除关联行时触发器递减标签 / 会社的作品数
        targets.push(
          {
            cache: 'gameContent',
            gameId: change.gameId,
            uniqueId: change.uniqueId
          },
          { cache: 'tagList' },
          { cache: 'companyList' }
        )
        deletedGameIds.add(change.gameId)
        break
      case 'taxonomyRenamed':
      case 'taxonomyDeleted':
        // 游戏详情内嵌标签名, 简介内嵌标签与会社 (id、名字、作品数、别名)。标签 / 会社列表
        // 的失效还由入口直接调 (T15 S3 未做)
        for (const gameId of change.gameIds) {
          targets.push({ cache: 'gameContent', gameId })
        }
        break
      case 'favoritesRemoved':
        // 游戏详情内嵌 favorite_count
        for (const gameId of change.gameIds) {
          targets.push({ cache: 'gameContent', gameId })
        }
        break
      default: {
        const unreachable: never = change
        throw new Error(`未知的缓存变更: ${JSON.stringify(unreachable)}`)
      }
    }
  }

  const planned = new Map<string, KunCacheTarget>()
  for (const target of targets) {
    // 被删 game 的资源详情版本键已不可达, 写一个新版本号只会多留一个带 24 小时 TTL 的键
    if (
      target.cache === 'resourceDetail' &&
      deletedGameIds.has(target.gameId)
    ) {
      continue
    }
    const key = targetKey(target)
    // 同一目标只留一条; 同一 game 的详情优先留知道 uniqueId 的那条 (不用回库查)
    if (
      !planned.has(key) ||
      (target.cache === 'gameContent' && target.uniqueId !== undefined)
    ) {
      planned.set(key, target)
    }
  }
  return [...planned.values()]
}

// 被共享缓存内嵌、但刻意不精确失效的字段: 写入之后最多陈旧到缓存的 TTL。每个内嵌的跨行字段,
// 要么在上面的规划里有一条边, 要么在这里有一条带理由的记录。accepted 是论证时假定的陈旧上限,
// 把 TTL 调到超过它时 __tests__/plan.test.ts 会变红, 要回来重新论证
export interface KunTtlTolerance {
  // 缓存的键前缀
  caches: readonly string[]
  field: string
  // 这些缓存里最长的 TTL (秒)
  ttl: number
  accepted: number
  reason: string
}

export const KUN_TTL_TOLERATED: readonly KunTtlTolerance[] = [
  {
    caches: ['game:<uniqueId>'],
    field: 'view (浏览数)',
    ttl: GAME_CACHE_DURATION,
    accepted: 300,
    reason:
      '浏览先记进 Redis 缓冲, 由 cron 每 2 分钟刷一次库 (flushGameViewsTask), 库里的数本来就不是实时的; 每次刷盘失效被浏览过的游戏, 等于让热门游戏的详情缓存形同虚设'
  },
  {
    caches: ['game:<uniqueId>'],
    field: 'download (游戏的下载数)',
    ttl: GAME_CACHE_DURATION,
    accepted: 300,
    reason:
      '下载是全站最高频的写入; 详情头部的下载数是展示用的累计数, 晚几分钟不影响任何判断, 每次下载都删一次详情两键会让热门游戏的缓存命中率归零'
  },
  {
    caches: ['game:resource:detail:<gameId>'],
    field: 'download 与 links[].download (资源与链接的下载数)',
    ttl: GAME_RESOURCE_DETAIL_CACHE_DURATION,
    accepted: 60,
    reason:
      '没有界面消费方 (资源卡片只渲染 likeCount, 列表按 sort_order 排序); 卡片若开始渲染下载数, 要在上面的 resourceReaction 规则里改成两者都失效'
  },
  {
    caches: ['resource:list:v2:*'],
    field: 'download (资源的下载数), 以及按下载数 / 点赞数排序时的行序',
    ttl: RESOURCE_LIST_CACHE_DURATION,
    accepted: 60,
    reason:
      '按这两种排序的列表几乎没有人看 (生产 12 天 169 次请求、没有一次命中, T25 S0, 2026-12-06), 为它精确失效要让每次下载与点赞都多一次 Redis 写; 排行晚一分钟不影响任何判断'
  },
  {
    caches: ['game:introduction:<uniqueId>'],
    field: 'tag[].count 与 company[].count (标签 / 会社的作品数)',
    ttl: GAME_INTRODUCTION_CACHE_DURATION,
    accepted: 300,
    reason:
      '这个数属于共享该标签或会社的全部游戏, 任何一部游戏增删关联都会改它; 精确失效要扇出到全部共享者, 一个热门标签就是几千部游戏'
  },
  {
    caches: ['game:introduction:<uniqueId>'],
    field: 'tag[].alias 与 company[].alias (标签 / 会社的别名)',
    ttl: GAME_INTRODUCTION_CACHE_DURATION,
    accepted: 300,
    reason:
      '没有界面消费方 (简介里的标签与会社只渲染名字和作品数); 只改别名或简介时不扇出到关联游戏, 改名与删除才扇出 (taxonomyRenamed / taxonomyDeleted)'
  },
  {
    caches: [
      'game:<uniqueId>',
      'game:comment:*',
      'game:resource:detail:*',
      'resource:list:v2:*',
      'home:v3:*'
    ],
    field: '作者 / 评论者的 name 与 avatar',
    ttl: Math.max(
      GAME_CACHE_DURATION,
      COMMENT_CACHE_DURATION,
      GAME_RESOURCE_DETAIL_CACHE_DURATION,
      RESOURCE_LIST_CACHE_DURATION,
      HOME_CACHE_DURATION
    ),
    accepted: 300,
    reason:
      '改名、换头像 (含头像审核通过) 对单个用户很少发生, 而他的名字内嵌在他建档、评论、发资源的每一部游戏里; 精确失效要先反查全部这些游戏, 晚几分钟换过来可以接受'
  },
  {
    caches: ['game:resource:detail:*'],
    field: 'user.role (决定资源是否进「官方」分栏)',
    ttl: GAME_RESOURCE_DETAIL_CACHE_DURATION,
    accepted: 60,
    reason:
      '只在管理员授予或撤销管理员角色时变化, 极少发生; 影响的只是分栏, 不涉及可见性'
  },
  {
    caches: ['game:resource:detail:*', 'resource:list:v2:*', 'home:v3:*'],
    field: 'user.resourceCount 与 gameName (发布者的资源数、游戏名)',
    ttl: Math.max(
      GAME_RESOURCE_DETAIL_CACHE_DURATION,
      RESOURCE_LIST_CACHE_DURATION,
      HOME_CACHE_DURATION
    ),
    accepted: 60,
    reason:
      '资源数按用户跨游戏计, 在任一游戏下发资源都会改它; 游戏名由编辑改写。两者都只用于展示, 列表与首页的 60 秒 TTL 足够短'
  },
  {
    caches: ['galgame:list:*', 'home:v3:*'],
    field: '作品卡片的全部字段 (计数、评分、浏览数、标签与会社的成员资格)',
    ttl: Math.max(GALGAME_LIST_CACHE_DURATION, HOME_CACHE_DURATION),
    accepted: 60,
    reason:
      '整页列表缓存没有失效入口: 一次写入会落进哪些分页、排序与筛选的组合无法从写路径枚举, 只靠 60 秒 TTL'
  }
]
