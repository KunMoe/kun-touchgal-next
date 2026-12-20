'use client'

import { useState } from 'react'
import { Card, CardBody } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'
import { Link } from '~/components/ui/Link'
import { Tooltip } from '~/components/ui/Tooltip'
import { Star, ThumbsUp } from 'lucide-react'
import {
  KUN_GALGAME_RATING_PLAY_STATUS_MAP,
  KUN_GALGAME_RATING_RECOMMEND_MAP,
  KUN_GALGAME_RATING_SPOILER_MAP
} from '~/constants/galgame'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { KunSpoilerGate } from '~/components/kun/SpoilerGate'
import { buildRatingLink } from '~/utils/patch/patchLink'
import type { UserRating } from '~/types/api/user'

interface Props {
  rating: UserRating
}

const getRecommendColor = (
  recommend: string
): 'success' | 'primary' | 'default' | 'warning' | 'danger' => {
  switch (recommend) {
    case 'strong_yes':
      return 'success'
    case 'yes':
      return 'primary'
    case 'neutral':
      return 'default'
    case 'no':
      return 'warning'
    case 'strong_no':
      return 'danger'
    default:
      return 'default'
  }
}

const getScoreColor = (
  score: number
): 'success' | 'primary' | 'warning' | 'danger' => {
  if (score >= 8) {
    return 'success'
  }
  if (score >= 6) {
    return 'primary'
  }
  if (score >= 4) {
    return 'warning'
  }
  return 'danger'
}

export const UserRatingCard = ({ rating }: Props) => {
  const [isShowSummary, setIsShowSummary] = useState(
    rating.spoilerLevel === 'none'
  )
  const spoilerLabel =
    KUN_GALGAME_RATING_SPOILER_MAP[rating.spoilerLevel] ?? '本评价包含剧透'

  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Chip
            color={getScoreColor(rating.overall)}
            variant="flat"
            startContent={<Star className="size-4" fill="currentColor" />}
            className="gap-1"
          >
            {rating.overall}/10
          </Chip>

          <Chip
            color={getRecommendColor(rating.recommend)}
            variant="flat"
            size="sm"
          >
            {KUN_GALGAME_RATING_RECOMMEND_MAP[rating.recommend] ??
              rating.recommend}
          </Chip>

          <Chip variant="flat" size="sm">
            {KUN_GALGAME_RATING_PLAY_STATUS_MAP[rating.playStatus] ??
              rating.playStatus}
          </Chip>
        </div>

        {rating.shortSummary ? (
          <KunSpoilerGate
            isSpoiler={rating.spoilerLevel !== 'none'}
            isRevealed={isShowSummary}
            onRevealedChange={setIsShowSummary}
            labels={{
              reveal: `${spoilerLabel} — 点击显示`,
              hide: `${spoilerLabel} — 点击隐藏`
            }}
          >
            <p className="whitespace-pre-wrap leading-relaxed">
              {rating.shortSummary}
            </p>
          </KunSpoilerGate>
        ) : (
          <p className="text-sm text-default-500">这条评价没有填写短评内容</p>
        )}

        <div className="flex items-center justify-between text-default-500">
          <span className="text-sm text-muted-foreground">
            发布于 <KunTimeAgo date={rating.created} />
          </span>

          <Tooltip content="点赞数">
            <Chip
              startContent={<ThumbsUp className="size-4" />}
              variant="light"
              size="sm"
              className="gap-2 text-default-500"
            >
              {rating.like}
            </Chip>
          </Tooltip>
        </div>

        <div className="text-sm text-default-500">
          位置{' '}
          <Link
            size="sm"
            underline="always"
            href={buildRatingLink(rating.patchUniqueId, rating.id)}
          >
            {rating.patchName}
          </Link>
        </div>
      </CardBody>
    </Card>
  )
}
