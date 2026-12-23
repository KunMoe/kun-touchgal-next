import type { GameResource } from './resource'

export interface HomeCarousel {
  id: number
  galgameTitle: string
  description: string
  type: string[]
  language: string[]
  platform: string[]
}

export type HomeResource = GameResource
