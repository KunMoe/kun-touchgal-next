import type { KunIsoDate } from '~/types/date'

export interface PatchResourceLinkSummary {
  size: string
}

export interface PatchResource {
  id: number
  name: string
  section: string
  uniqueId: string
  type: string[]
  language: string[]
  platform: string[]
  emulatorType: string[]
  modelName: string
  primaryLink: PatchResourceLinkSummary | null
  download: number
  patchId: number
  patchName: string
  created: KunIsoDate
  user: KunUser & {
    resourceCount: number
    role: number
  }
}

export interface ResourceListResponse {
  resources: PatchResource[]
  total: number
}
