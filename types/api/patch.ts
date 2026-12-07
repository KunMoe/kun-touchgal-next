import { Tag } from './tag'
import type { KunSafeHtml } from '~/types/content'
import { Company } from './company'

export interface Patch {
  id: number
  uniqueId: string
  vndbId: string | null
  vndbRelationId: string | null
  bangumiId: number | null
  steamId: number | null
  dlsiteCode: string | null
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
  ratingSummary: PatchRatingSummary
  user: {
    id: number
    name: string
    avatar: string
  }
  created: string
  updated: string
  _count: {
    favorite_folder: number
    resource: number
    comment: number
  }
}

export interface PatchRatingSummary {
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

export interface PatchIntroduction {
  vndbId: string | null
  vndbRelationId?: string | null
  bangumiId?: number | null
  steamId?: number | null
  dlsiteCode?: string | null
  introduction: KunSafeHtml
  released: string
  alias: string[]
  tag: Tag[]
  company: Company[]
  resourceUpdateTime: Date | string
  created: Date | string
  updated: Date | string
}

export interface PatchUpdate {
  name: string
  alias: string[]
  introduction: string
}

export interface PatchResourceLink {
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

// 资源各种 DTO 共有的字段 (后台列表只到这一层), 由 app/api/patch/resource/_dto.ts 产出
export interface PatchResourceCore {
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
  links: PatchResourceLink[]
  status: number
  userId: number
  patchId: number
  created: string
  user: KunUser & {
    role: number
  }
}

// 前台的资源 DTO: 资源 tab 列表、资源详情, 以及发布与编辑的响应
export interface PatchResource extends PatchResourceCore {
  likeCount: number
  isLike: boolean
  user: PatchResourceCore['user'] & {
    patchCount: number
  }
}

export interface PatchComment {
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
  patchId: number
  created: string
  updated: string
  reply: PatchComment[]
  user: KunUser
  quotedContent?: string | null
  quotedUsername?: string | null
  // 直接父评论 id (根评论为 null); 缓存里升级前写入的旧页面缺此字段
  replyToId?: number | null
  replyToUser?: KunUser | null
}

export interface PatchCommentResponse {
  comments: PatchComment[]
  total: number
  currentPage: number
}
