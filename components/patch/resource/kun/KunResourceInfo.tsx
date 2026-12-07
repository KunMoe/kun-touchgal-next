import { KunPatchAttribute } from './KunPatchAttribute'
import type { KunMoyuRenderedResource } from '~/types/api/kun/moyu-moe'

interface Props {
  resource: KunMoyuRenderedResource
}

export const KunResourceInfo = ({ resource }: Props) => {
  return (
    <KunPatchAttribute
      types={resource.type}
      languages={resource.language}
      platforms={resource.platform}
      modelName={resource.model_name}
      size="sm"
    />
  )
}
