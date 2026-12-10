'use client'

import { useState, useTransition } from 'react'
import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Trash2 } from 'lucide-react'
import Link from 'next/link'
import { KunImage } from '~/components/ui/Image'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { kunFetchPut } from '~/utils/kunFetch'
import { bannerVariantUrl } from '~/utils/imageVariant'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'

interface Props {
  galgame: GalgameCard
  folderId: number
  pageUid: number
  currentUserUid: number
  onRemoveFavorite: (patchId: number) => void
}

export const UserGalgameCard = ({
  galgame,
  folderId,
  pageUid,
  currentUserUid,
  onRemoveFavorite
}: Props) => {
  const [isPending, startTransition] = useTransition()
  const [bannerFailed, setBannerFailed] = useState(false)

  const {
    isOpen: isOpenDelete,
    onOpen: onOpenDelete,
    onClose: onCloseDelete
  } = useDisclosure()
  const handleRemoveFavorite = () => {
    startTransition(async () => {
      try {
        const res = await kunFetchPut(`/patch/favorite`, {
          patchId: galgame.id,
          folderId,
          isAdd: false
        })
        kunErrorHandler(res, () => {
          onCloseDelete()
          toast.success('取消收藏成功')
          onRemoveFavorite(galgame.id)
        })
      } catch (error) {
        errorReporter(error)
      }
    })
  }

  return (
    <Card className="relative w-full border border-default-100 dark:border-default-200">
      {pageUid === currentUserUid && (
        <KunButton
          isIconOnly
          size="sm"
          radius="full"
          color="danger"
          variant="solid"
          aria-label="从收藏夹移除"
          className="absolute right-1.5 top-1.5 z-20 opacity-70 hover:opacity-100"
          onPress={onOpenDelete}
          isPending={isPending}
        >
          <Trash2 className="size-4" />
        </KunButton>
      )}

      <Link
        target="_blank"
        href={`/${galgame.uniqueId}`}
        prefetch={false}
        className="group block w-full outline-none"
      >
        <CardHeader className="p-0">
          <div className="relative w-full overflow-hidden rounded-t-lg opacity-90">
            <KunImage
              alt={galgame.name}
              className="size-full object-cover opacity-90"
              radius="none"
              removeWrapper={true}
              src={
                galgame.banner && !bannerFailed
                  ? bannerVariantUrl(galgame.banner, 'mini')
                  : '/touchgal.avif'
              }
              style={{ aspectRatio: '16/9' }}
              onError={() => setBannerFailed(true)}
            />
          </div>
        </CardHeader>

        <CardBody className="gap-3">
          <span className="font-semibold transition-colors text-sm sm:text-base line-clamp-2 group-hover:text-primary-500 group-focus-visible:text-primary-500">
            {galgame.name}
          </span>
        </CardBody>
      </Link>

      <Modal isOpen={isOpenDelete} onClose={onCloseDelete} placement="center">
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">移除游戏</ModalHeader>
          <ModalBody>您确定要从收藏夹移除这个游戏吗</ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onCloseDelete}>
              取消
            </KunButton>
            <KunButton
              color="danger"
              onPress={handleRemoveFavorite}
              isPending={isPending}
            >
              移除
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Card>
  )
}
