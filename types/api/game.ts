import { Tag } from './tag'
import type { KunSafeHtml } from '~/types/content'
import type { KunIsoDate } from '~/types/date'
import { Company } from './company'

export interface Game {
  id: number
  uniqueId: string
  vndbId: string | null
  vndbRelationId: string | null
  bangumiId: number | null
  steamId: number | null
  dlsiteCode: string | null
  officialLink: string | null
  name: string
  banner: string
  introduction: string
  status: number
  view: number
  download: number
  alias: string[]
  type: string[]
  language: string[]
  platform: string[]
  tags: string[]
  isFavorite: boolean
  contentLimit: string
  ratingSummary: GameRatingSummary
  user: {
    id: number
    name: string
    avatar: string
  }
  created: KunIsoDate
  updated: KunIsoDate
  _count: {
    favorite_folder: number
    resource: number
    comment: number
  }
}

export interface GameRatingSummary {
  average: number
  count: number
  histogram: { score: number; count: number }[]
  recommend: {
    strong_no: number
    no: number
    neutral: number
    yes: number
    strong_yes: number
  }
}

// 作品页「游戏截图」模块的一张图: url 是公开地址, 按 id 升序显示
export interface GameScreenshot {
  id: number
  url: string
}

export interface GameIntroduction {
  vndbId: string | null
  vndbRelationId?: string | null
  bangumiId?: number | null
  steamId?: number | null
  dlsiteCode?: string | null
  // 只有「游戏介绍」正文; 截图与 PV 是下面两个字段, 各自一个模块
  introduction: KunSafeHtml
  screenshots: GameScreenshot[]
  // PV 视频文件的地址, 没有时为 null
  pvLink: string | null
  released: string
  alias: string[]
  tag: Tag[]
  company: Company[]
  resourceUpdateTime: KunIsoDate
  created: KunIsoDate
  updated: KunIsoDate
}

export interface GameUpdate {
  name: string
  alias: string[]
  introduction: string
}

export interface GameResourceLink {
  id: number
  storage: string
  size: string
  code: string
  password: string
  hash: string
  content: string
  sortOrder: number
  download: number
}

// 资源各种 DTO 共有的字段 (后台列表只到这一层), 由 app/api/game/resource/_dto.ts 产出
export interface GameResourceCore {
  id: number
  name: string
  section: string
  uniqueId: string
  type: string[]
  language: string[]
  note: string
  platform: string[]
  emulatorType: string[]
  modelName: string
  download: number
  links: GameResourceLink[]
  status: number
  userId: number
  gameId: number
  created: KunIsoDate
  user: KunUser & {
    role: number
  }
}

// 前台的资源 DTO: 资源 tab 列表、资源详情, 以及发布与编辑的响应
export interface GameResource extends GameResourceCore {
  likeCount: number
  isLike: boolean
  user: GameResourceCore['user'] & {
    resourceCount: number
  }
}

export interface GameComment {
  id: number
  uniqueId: string
  content: KunSafeHtml
  contentPreview?: string
  isLike: boolean
  isSpoiler: boolean
  status: number
  likeCount: number
  parentId: number | null
  userId: number
  gameId: number
  created: KunIsoDate
  updated: KunIsoDate
  reply: GameComment[]
  user: KunUser
  quotedContent?: string | null
  quotedUsername?: string | null
  // 直接父评论 id (根评论为 null); 缓存里升级前写入的旧页面缺此字段
  replyToId?: number | null
  replyToUser?: KunUser | null
}
