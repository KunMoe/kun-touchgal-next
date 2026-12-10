'use client'

import { useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { kunFetchDelete } from '~/utils/kunFetch'
import type { KunApiOut } from '~/types/api/contract'
import { KunButton } from '~/components/ui/Button'

interface Props {
  conversationId: number
  otherUserName: string
}

export const DeleteConversationButton = ({
  conversationId,
  otherUserName
}: Props) => {
  const router = useRouter()
  const { isOpen, onOpen, onClose, onOpenChange } = useDisclosure()
  const [isDeleting, setIsDeleting] = useState(false)

  const handleDeleteConversation = async () => {
    setIsDeleting(true)

    const response = await kunFetchDelete<
      KunApiOut<'DELETE', '/message/conversation/[id]'>
    >(`/message/conversation/${conversationId}`, { action: 'conversation' })

    if (typeof response === 'string') {
      toast.error(response)
      setIsDeleting(false)
      return
    }

    toast.success('私聊已删除')
    onClose()
    router.push('/message/chat')
    setIsDeleting(false)
  }

  return (
    <>
      <KunButton
        variant="light"
        color="danger"
        size="sm"
        isIconOnly
        aria-label="删除该私聊"
        onPress={onOpen}
      >
        <Trash2 className="size-4" />
      </KunButton>

      <Modal isOpen={isOpen} onOpenChange={onOpenChange} placement="center">
        <ModalContent>
          <ModalHeader>删除私聊</ModalHeader>
          <ModalBody>
            <p>确定要删除与 {otherUserName} 的私聊吗？</p>
            <p className="text-sm text-danger">
              删除后会同步清空该会话中的全部消息，且不可撤销。
            </p>
          </ModalBody>
          <ModalFooter>
            <KunButton
              variant="light"
              onPress={onClose}
              isDisabled={isDeleting}
            >
              取消
            </KunButton>
            <KunButton
              color="danger"
              onPress={handleDeleteConversation}
              isPending={isDeleting}
            >
              删除
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}
