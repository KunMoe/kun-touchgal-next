import type { KunIsoDate } from '~/types/date'

export interface UserInfo {
  id: number
  requestUserUid: number
  name: string
  email: string
  avatar: string
  bio: string
  role: number
  status: number
  registerTime: KunIsoDate
  moemoepoint: number
  follower: number
  following: number
  isFollow: boolean
  _count: {
    patch: number
    patch_resource: number
    patch_comment: number
    patch_favorite: number
    patch_rating: number
  }
}

export interface UserFollow {
  id: number
  name: string
  avatar: string
  bio: string
  follower: number
  following: number
  isFollow: boolean
}

export interface UserResource {
  id: number
  patchUniqueId: string
  patchId: number
  patchName: string
  patchBanner: string
  type: string[]
  language: string[]
  platform: string[]
  emulatorType: string[]
  modelName: string
  created: KunIsoDate
}

export interface UserContribute {
  id: number
  patchUniqueId: string
  patchId: number
  patchName: string
  created: KunIsoDate
}

export interface UserComment {
  id: number
  patchUniqueId: string
  content: string
  like: number
  userId: number
  patchId: number
  resourceId?: number | null
  patchName: string
  created: KunIsoDate
  quotedUserUid?: number | null
  quotedUsername?: string | null
}

export interface UserRating {
  id: number
  patchUniqueId: string
  patchName: string
  recommend: string
  overall: number
  playStatus: string
  shortSummary: string
  spoilerLevel: string
  like: number
  created: KunIsoDate
}

export interface FloatingCardUser {
  id: number
  name: string
  avatar: string
  bio: string
  moemoepoint: number
  role: number
  isFollow: boolean
  _count: {
    follower: number
    patch: number
    patch_resource: number
  }
}

export interface UserFavoritePatchFolder {
  id: number
  name: string
  description?: string
  is_public: boolean
  isAdd: boolean
  _count: { patch: number }
}
