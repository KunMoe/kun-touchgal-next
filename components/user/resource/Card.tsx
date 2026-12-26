'use client'

import { Chip } from '~/components/ui/Chip'
import { KunCardLink, CardBody } from '~/components/ui/Card'
import { GalgameCardBanner } from '~/components/galgame/CardBanner'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { KunResourceAttribute } from '~/components/kun/ResourceAttribute'
import { buildResourceLink } from '~/utils/game/gameLink'

import type { UserResource as UserResourceType } from '~/types/api/user'

interface Props {
  resource: UserResourceType
}

export const UserResourceCard = ({ resource }: Props) => {
  return (
    <KunCardLink
      href={buildResourceLink(resource.gameUniqueId, resource.id)}
      prefetch={false}
      className="w-full"
    >
      <CardBody className="p-4">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="relative w-full sm:h-auto sm:w-40">
            <GalgameCardBanner
              banner={resource.gameBanner}
              alt={resource.gameName}
              className="object-cover w-full rounded-lg max-h-52 bg-default-100"
              radius="lg"
              removeWrapper
              style={{ aspectRatio: '16/9' }}
            />
          </div>
          <div className="flex-1 space-y-3">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <h2 className="text-lg font-semibold transition-colors line-clamp-2 hover:text-primary-500">
                {resource.gameName}
              </h2>
              <Chip variant="flat">
                <KunTimeAgo date={resource.created} />
              </Chip>
            </div>

            <KunResourceAttribute
              types={resource.type}
              languages={resource.language}
              platforms={resource.platform}
              emulatorType={resource.emulatorType}
              modelName={resource.modelName}
              size="sm"
            />
          </div>
        </div>
      </CardBody>
    </KunCardLink>
  )
}
