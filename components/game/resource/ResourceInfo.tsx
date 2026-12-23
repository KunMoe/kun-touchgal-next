'use client'

import { KunResourceAttribute } from '~/components/kun/ResourceAttribute'
import type { GameResource } from '~/types/api/game'

interface Props {
  resource: GameResource
}

export const ResourceInfo = ({ resource }: Props) => {
  return (
    <div className="space-y-2">
      <KunResourceAttribute
        types={resource.type}
        languages={resource.language}
        platforms={resource.platform}
        emulatorType={resource.emulatorType}
        modelName={resource.modelName}
        size="sm"
      />
    </div>
  )
}
