import type { KunIsoDate } from '~/types/date'

declare global {
  interface GalgameCard {
    id: number
    uniqueId: string
    name: string
    banner: string
    view: number
    download: number
    type: string[]
    language: string[]
    platform: string[]
    created: KunIsoDate
    _count: {
      favorite_folder: number
      resource: number
      comment: number
    }
    averageRating?: number
  }
}
