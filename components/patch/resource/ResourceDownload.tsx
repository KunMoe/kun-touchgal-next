'use client'

import { useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { KunUser } from '~/components/kun/floating-card/KunUser'
import { Download } from 'lucide-react'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { ResourceLikeButton } from './ResourceLike'
import { ResourceDownloadCard } from './DownloadCard'
import { getResourceView } from './resourceView'
import type { PatchResource } from '~/types/api/patch'
import { isPendingStatus } from '~/constants/contentStatus'

interface Props {
  resource: PatchResource
  updateResourceLocal: (
    resourceId: number,
    partial: Partial<PatchResource>
  ) => void
}

// 资源备注不在卡片上展示, 点击资源名进入资源详情页查看简介与评论
export const ResourceDownload = ({ resource, updateResourceLocal }: Props) => {
  const isPending = isPendingStatus('resource', resource.status)
  const [showLinks, setShowLinks] = useState(() =>
    getResourceView().expandedIds.has(resource.id)
  )

  const toggleLinks = () => {
    const { expandedIds } = getResourceView()
    if (showLinks) {
      expandedIds.delete(resource.id)
    } else {
      expandedIds.add(resource.id)
    }
    setShowLinks(!showLinks)
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-between">
        <KunUser
          user={resource.user}
          userProps={{
            name: resource.user.name,
            description: (
              <>
                发布于{' '}
                <KunTimeAgo date={resource.created} maxRelativeDays={7} />
              </>
            ),
            avatarProps: {
              showFallback: true,
              src: resource.user.avatar,
              name: resource.user.name.charAt(0).toUpperCase()
            }
          }}
        />

        <div className="flex gap-2">
          <ResourceLikeButton
            resourceId={resource.id}
            authorId={resource.user.id}
            isLike={resource.isLike}
            likeCount={resource.likeCount}
            isDisabled={isPending}
            onChange={(next) => updateResourceLocal(resource.id, next)}
          />
          <KunButton
            color="primary"
            isIconOnly
            aria-label={`下载 Galgame 资源`}
            isDisabled={isPending}
            onPress={toggleLinks}
          >
            <Download className="size-4" />
          </KunButton>
        </div>
      </div>

      {showLinks && (
        <div className="space-y-3">
          {resource.links.map((link) => (
            <ResourceDownloadCard
              key={link.id}
              resource={resource}
              link={link}
            />
          ))}
        </div>
      )}
    </div>
  )
}
