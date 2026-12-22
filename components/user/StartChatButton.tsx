'use client'

import { useState } from 'react'
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { MessageSquare } from 'lucide-react'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { errorReporter } from '~/utils/kunErrorHandler'
import { patchKunUser } from '~/store/session'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'

interface Props {
  targetUserId: number
}

interface CheckResponse {
  exists?: boolean
  conversationId?: number
  needsPayment?: boolean
  cost?: number
  currentPoints?: number
  targetUserName?: string
  error?: string
}

export const StartChatButton = ({ targetUserId }: Props) => {
  const [loading, setLoading] = useState(false)
  const [checkResult, setCheckResult] = useState<CheckResponse | null>(null)
  const { isOpen, onOpen, onClose } = useDisclosure()
  const router = useRouter()

  const handleStartChat = async () => {
    setLoading(true)
    try {
      const checkResponse = await kunFetchGet('/message/conversation/check', {
        targetUserId
      })

      if (typeof checkResponse === 'string') {
        toast.error(checkResponse)
        setLoading(false)
        return
      }

      if (checkResponse.error) {
        toast.error(checkResponse.error)
        setLoading(false)
        return
      }

      if (checkResponse.exists) {
        router.push(`/message/chat/${checkResponse.conversationId}`)
        return
      }

      setCheckResult(checkResponse)
      setLoading(false)
      onOpen()
    } catch (error) {
      errorReporter(error)
      setLoading(false)
    }
  }

  const handleConfirmCreate = async () => {
    setLoading(true)
    onClose()

    try {
      const response = await kunFetchPost('/message/conversation', {
        targetUserId
      })

      if (typeof response === 'string') {
        toast.error(response)
        setLoading(false)
        return
      }

      if (response.isNew && checkResult?.needsPayment) {
        patchKunUser({ moemoepointDelta: -(checkResult.cost ?? 0) })
        toast.success(`已创建新会话，消耗 ${checkResult.cost} 萌萌点`)
      } else if (response.isNew) {
        toast.success('已创建新会话')
      }

      router.push(`/message/chat/${response.conversationId}`)
    } catch (error) {
      errorReporter(error)
      setLoading(false)
    }
  }

  return (
    <>
      <KunButton
        startContent={<MessageSquare className="size-4" />}
        color="default"
        variant="flat"
        fullWidth
        isPending={loading}
        onPress={handleStartChat}
      >
        私聊
      </KunButton>

      <Modal isOpen={isOpen} onClose={onClose} placement="center">
        <ModalContent>
          <ModalHeader>发起私聊</ModalHeader>
          <ModalBody>
            {checkResult?.needsPayment ? (
              <div className="space-y-3">
                <p>
                  您即将与{' '}
                  <span className="font-bold">
                    {checkResult.targetUserName}
                  </span>{' '}
                  发起私聊。
                </p>
                <div className="p-3 rounded-lg bg-warning-50 dark:bg-warning-100/10 border border-warning-200 dark:border-warning-500/20">
                  <p className="text-warning-600 dark:text-warning-500 font-medium">
                    开启新会话将消耗{' '}
                    <span className="text-lg font-bold">
                      {checkResult.cost}
                    </span>{' '}
                    萌萌点
                  </p>
                </div>
                <p className="text-default-500 text-sm">
                  您当前的萌萌点：
                  <span className="font-medium">
                    {checkResult.currentPoints}
                  </span>
                </p>
              </div>
            ) : (
              <p>
                您即将与{' '}
                <span className="font-bold">{checkResult?.targetUserName}</span>{' '}
                发起私聊。
              </p>
            )}
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onClose}>
              取消
            </KunButton>
            <KunButton
              color="primary"
              onPress={handleConfirmCreate}
              isPending={loading}
            >
              确认
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}
