'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { KunButton } from '~/components/ui/Button'
import { Download, Pencil, Share2, Trash2 } from 'lucide-react'
import { useRouter } from '@bprogress/next/app'
import { usePathname, useSearchParams } from 'next/navigation'
import { useUserStore } from '~/store/userStore'
import { can } from '~/constants/permission'
import { kunCopy } from '~/utils/kunCopy'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { FavoriteButton } from './button/favorite/FavoriteButton'
import { RatingButton } from './button/rating/RatingButton'
import { FeedbackButton } from './button/FeedbackButton'
import { BuyButton } from './button/BuyButton'
import type { Patch } from '~/types/api/patch'
import type { PatchPurchaseLink } from '~/utils/patch/purchaseLink'

const DeletePatchDialog = dynamic(() => import('./DeletePatchDialog'), {
  ssr: false,
  loading: () => null
})

interface PatchHeaderActionsProps {
  patch: Patch
  purchaseLinks: PatchPurchaseLink[]
}

export const PatchHeaderActions = ({
  patch,
  purchaseLinks
}: PatchHeaderActionsProps) => {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const user = useUserStore((state) => state.user)

  const [isDeleteOpen, setIsDeleteOpen] = useState(false)

  const handleClickDownloadNav = () => {
    const params = new URLSearchParams(searchParams.toString())
    params.set('tab', 'resources')
    params.delete('commentId')
    params.delete('ratingId')
    const query = params.toString()
    // 已在资源 tab 时地址不变; pushState 不像 router.push 那样同址去重, 会多一条历史记录
    if (query === searchParams.toString()) {
      return
    }
    window.history.pushState(
      null,
      '',
      query ? `${pathname}?${query}` : pathname
    )
  }

  const handleShareLink = () => {
    const text = `${patch.name} - ${kunMoyuMoe.domain.main}/${patch.uniqueId}`
    kunCopy(text)
  }

  return (
    <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
      <div className="flex flex-wrap gap-2">
        <KunButton
          color="primary"
          variant="shadow"
          startContent={<Download className="size-4" />}
          onPress={handleClickDownloadNav}
          size="sm"
          title="下载游戏"
        >
          下载
        </KunButton>

        <BuyButton links={purchaseLinks} />

        <RatingButton patchId={patch.id} />

        <FavoriteButton patchId={patch.id} isFavorite={patch.isFavorite} />

        <KunButton
          variant="bordered"
          isIconOnly
          size="sm"
          onPress={handleShareLink}
          aria-label="复制分享链接"
          title="复制分享链接"
        >
          <Share2 className="size-4" />
        </KunButton>

        {can(user, 'galgame.rewrite') ? (
          <>
            <KunButton
              variant="bordered"
              isIconOnly
              size="sm"
              onPress={() => router.push(`/edit/rewrite/${patch.uniqueId}`)}
              aria-label="编辑游戏信息"
              title="编辑游戏信息"
            >
              <Pencil className="size-4" />
            </KunButton>

            {can(user, 'galgame.delete') && (
              <KunButton
                variant="bordered"
                isIconOnly
                size="sm"
                onPress={() => setIsDeleteOpen(true)}
                aria-label="删除游戏"
                title="删除游戏"
              >
                <Trash2 className="size-4" />
              </KunButton>
            )}

            <FeedbackButton patch={patch} />
          </>
        ) : (
          <FeedbackButton patch={patch} />
        )}
      </div>

      <p className="text-xs text-default-500">
        收藏后, 有新资源发布时, 您将收到通知
      </p>

      {isDeleteOpen && (
        <DeletePatchDialog
          patchId={patch.id}
          isOpen={isDeleteOpen}
          onClose={() => setIsDeleteOpen(false)}
        />
      )}
    </div>
  )
}
