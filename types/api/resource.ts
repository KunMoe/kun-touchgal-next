import type { KunIsoDate } from '~/types/date'

export interface GameResourceLinkSummary {
  size: string
}

export interface GameResource {
  id: number
  name: string
  section: string
  uniqueId: string
  type: string[]
  language: string[]
  platform: string[]
  emulatorType: string[]
  modelName: string
  primaryLink: GameResourceLinkSummary | null
  download: number
  gameId: number
  gameName: string
  created: KunIsoDate
  user: KunUser & {
    resourceCount: number
    role: number
  }
}

export interface ResourceListResponse {
  resources: GameResource[]
  total: number
}
