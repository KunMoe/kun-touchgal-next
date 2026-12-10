'use client'

import { Chip } from '~/components/ui/Chip'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { CREATOR_APPLICATION_STATUS_MAP } from '~/constants/ticket'
import { ActionButton } from './ActionButton'
import { KunUser } from '~/components/kun/floating-card/KunUser'
import type { AdminCreator } from '~/types/api/admin'
import type { CreatorApplicationStatus } from '~/constants/ticket'

interface RenderCellProps {
  creator: AdminCreator
  columnKey: string
  onUpdate: (creatorId: number, status: CreatorApplicationStatus) => void
}

const STATUS_COLOR = {
  pending: 'warning',
  approved: 'success',
  declined: 'danger'
} as const satisfies Record<CreatorApplicationStatus, string>

export const RenderCell = ({
  creator,
  columnKey,
  onUpdate
}: RenderCellProps) => {
  switch (columnKey) {
    case 'user':
      return (
        <KunUser
          user={creator.user}
          userProps={{
            name: creator.user.name,
            description: `已发布 ${creator.patchResourceCount} 个资源`,
            avatarProps: {
              src: creator.user.avatar
            }
          }}
        />
      )
    case 'status':
      return (
        <Chip color={STATUS_COLOR[creator.status]} variant="flat" size="sm">
          {CREATOR_APPLICATION_STATUS_MAP[creator.status]}
        </Chip>
      )
    case 'created':
      return <KunTimeAgo date={creator.created} />
    case 'actions':
      return creator.status === 'pending' ? (
        <ActionButton creator={creator} onUpdate={onUpdate} />
      ) : (
        <Chip variant="flat" color="success">
          已处理
        </Chip>
      )
    default:
      return null
  }
}
