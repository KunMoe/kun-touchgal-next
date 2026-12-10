'use client'

import { Card, CardBody } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'
import { Link } from '~/components/ui/Link'
import { Tooltip } from '~/components/ui/Tooltip'
import { Heart } from 'lucide-react'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { buildCommentLink } from '~/utils/patch/patchLink'
import type { UserComment } from '~/types/api/user'

interface Props {
  comment: UserComment
}

export const UserCommentCard = ({ comment }: Props) => {
  return (
    <Card>
      <CardBody className="space-y-2">
        {comment.quotedUserUid && (
          <h4 className="space-x-2">
            <span className="text-default-500">回复给</span>
            <Link href={`/user/${comment.quotedUserUid}/comment`}>
              {comment.quotedUsername}
            </Link>
          </h4>
        )}

        <p>{comment.content}</p>

        <div className="flex items-center justify-between text-default-500">
          <span className="text-sm text-muted-foreground">
            发布于 <KunTimeAgo date={comment.created} />
          </span>

          <Tooltip content="点赞数">
            <Chip
              startContent={<Heart className="size-4" />}
              variant="light"
              size="sm"
              className="gap-2 text-default-500"
            >
              {comment.like}
            </Chip>
          </Tooltip>
        </div>

        <div className="text-sm text-default-500">
          位置{' '}
          <Link
            size="sm"
            underline="always"
            href={buildCommentLink(
              comment.patchUniqueId,
              comment.id,
              comment.resourceId ?? null
            )}
          >
            {comment.patchName}
          </Link>
        </div>
      </CardBody>
    </Card>
  )
}
