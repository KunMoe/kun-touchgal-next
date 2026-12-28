'use client'

import { Chip } from '~/components/ui/Chip'
import Link from 'next/link'
import { GalgameCardBanner } from '~/components/galgame/CardBanner'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { KunUser } from '~/components/kun/floating-card/KunUser'
import type { AdminGalgame } from '~/types/api/admin'

export const RenderCell = (galgame: AdminGalgame, columnKey: string) => {
  switch (columnKey) {
    case 'banner':
      return (
        <GalgameCardBanner
          banner={galgame.banner}
          alt={galgame.name}
          className="object-cover"
          width={128}
          style={{ aspectRatio: '16/9' }}
        />
      )
    case 'name':
      return (
        <Link
          href={`/${galgame.uniqueId}`}
          target="_blank"
          rel="noopener noreferrer"
          prefetch={false}
          className="font-medium hover:text-primary-500"
        >
          {galgame.name}
        </Link>
      )
    case 'user':
      return (
        <KunUser
          user={galgame.user}
          userProps={{
            name: galgame.user.name,
            avatarProps: {
              src: galgame.user.avatar
            }
          }}
        />
      )
    case 'created':
      return (
        <Chip size="sm" variant="light">
          <KunTimeAgo date={galgame.created} />
        </Chip>
      )
    default:
      return null
  }
}
