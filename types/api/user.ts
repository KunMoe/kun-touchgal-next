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
    game: number
    game_resource: number
    game_comment: number
    game_favorite: number
    game_rating: number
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
  gameUniqueId: string
  gameId: number
  gameName: string
  gameBanner: string
  type: string[]
  language: string[]
  platform: string[]
  emulatorType: string[]
  modelName: string
  created: KunIsoDate
}

export interface UserContribute {
  id: number
  gameUniqueId: string
  gameId: number
  gameName: string
  created: KunIsoDate
}

export interface UserComment {
  id: number
  gameUniqueId: string
  content: string
  like: number
  userId: number
  gameId: number
  resourceId?: number | null
  gameName: string
  created: KunIsoDate
  quotedUserUid?: number | null
  quotedUsername?: string | null
}

export interface UserRating {
  id: number
  gameUniqueId: string
  gameName: string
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
    game: number
    game_resource: number
  }
}

export interface UserFavoriteGameFolder {
  id: number
  name: string
  description?: string
  is_public: boolean
  isAdd: boolean
  _count: { game: number }
}
