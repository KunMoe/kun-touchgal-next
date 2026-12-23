import type { KunIsoDate } from '~/types/date'

export interface KunGameRating {
  id: number
  uniqueId: string
  recommend: string
  overall: number
  playStatus: string
  shortSummary: string
  spoilerLevel: string
  status: number
  isLike: boolean
  likeCount: number
  userId: number
  gameId: number
  created: KunIsoDate
  updated: KunIsoDate
  user: KunUser
}

export interface KunGameRatingInput {
  gameId: number
  recommend: string
  overall: number
  playStatus: string
  shortSummary: string
  spoilerLevel: string
}

export interface KunGameRatingUpdateInput {
  ratingId: number
  recommend: string
  overall: number
  playStatus: string
  shortSummary: string
  spoilerLevel: string
}
