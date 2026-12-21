'use client'

import { useState } from 'react'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { kunFetchDelete } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import toast from 'react-hot-toast'
import { useRouter } from '@bprogress/next/app'
import type { Tag } from '~/types/api/tag'
import { KunButton } from '~/components/ui/Button'

interface Props {
  tag: Tag
  isOpen: boolean
  onClose: () => void
}

export const DeleteTagModal = ({ tag, isOpen, onClose }: Props) => {
  const router = useRouter()
  const [deleting, setDeleting] = useState(false)
  const handleDeleteTag = async () => {
    setDeleting(true)
    const res = await kunFetchDelete('/tag', {
      tagId: tag.id
    })
    kunErrorHandler(res, () => {
      onClose()
      router.push('/tag')
      toast.success('标签删除成功')
    })
    setDeleting(false)
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} placement="center">
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">删除标签</ModalHeader>
        <ModalBody>
          <p>
            您确定要删除这个标签吗, 这将会同步删除所有 Galgame 中含有的本标签,
            该操作不可撤销
          </p>
          <p className="pl-4 border-l-4 border-primary-500">{tag.name}</p>
        </ModalBody>
        <ModalFooter>
          <KunButton variant="light" onPress={onClose}>
            取消
          </KunButton>
          <KunButton
            color="danger"
            onPress={handleDeleteTag}
            isPending={deleting}
          >
            删除
          </KunButton>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
