import type { KunIsoDate } from '~/types/date'

export interface KunPatchRating {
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
  patchId: number
  created: KunIsoDate
  updated: KunIsoDate
  user: KunUser
}

export interface KunPatchRatingInput {
  patchId: number
  recommend: string
  overall: number
  playStatus: string
  shortSummary: string
  spoilerLevel: string
}

export interface KunPatchRatingUpdateInput {
  ratingId: number
  recommend: string
  overall: number
  playStatus: string
  shortSummary: string
  spoilerLevel: string
}
