'use client'

import { useState } from 'react'
import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger
} from '~/components/ui/Dropdown'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Textarea } from '~/components/ui/Textarea'
import { MoreVertical } from 'lucide-react'
import { kunFetchPost } from '~/utils/kunFetch'
import { errorReporter } from '~/utils/kunErrorHandler'
import type { AdminFeedback } from '~/types/api/admin'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'

interface Props {
  initialFeedback: AdminFeedback
  onHandled?: (feedbackId: number, reply: string) => void
}

export const FeedbackHandler = ({ initialFeedback, onHandled }: Props) => {
  const {
    isOpen: isOpenHandle,
    onOpen: onOpenHandle,
    onClose: onCloseHandle
  } = useDisclosure()
  const [handleContent, setHandleContent] = useState('')
  const [updating, setUpdating] = useState(false)
  const handleUpdateFeedback = async () => {
    setUpdating(true)
    try {
      const reply = handleContent.trim()
      const res = await kunFetchPost('/admin/feedback/handle', {
        feedbackId: initialFeedback.id,
        content: reply
      })
      if (typeof res === 'string') {
        toast.error(res)
      } else {
        onCloseHandle()
        setHandleContent('')
        toast.success('处理反馈成功!')
        onHandled?.(initialFeedback.id, reply)
      }
    } catch (error) {
      errorReporter(error)
    } finally {
      setUpdating(false)
    }
  }

  return (
    <>
      <Dropdown>
        <DropdownTrigger>
          <KunButton
            isIconOnly
            aria-label="反馈操作菜单"
            size="sm"
            variant="light"
          >
            <MoreVertical size={16} />
          </KunButton>
        </DropdownTrigger>
        <DropdownMenu
          disabledKeys={initialFeedback.status === 'handled' ? ['handle'] : []}
        >
          <DropdownItem key="handle" onPress={onOpenHandle}>
            处理该反馈
          </DropdownItem>
        </DropdownMenu>
      </Dropdown>

      <Modal
        isOpen={isOpenHandle}
        onClose={onCloseHandle}
        placement="center"
        scrollBehavior="inside"
      >
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">处理反馈</ModalHeader>
          <ModalBody className="gap-4">
            <Textarea
              value={handleContent}
              label="反馈回复内容 (可选)"
              onChange={(e) => setHandleContent(e.target.value)}
              placeholder="点击确定会通知用户该反馈已被处理"
              minRows={3}
              maxRows={8}
            />
          </ModalBody>
          <ModalFooter>
            <KunButton
              variant="light"
              onPress={() => {
                setHandleContent('')
                onCloseHandle()
              }}
            >
              取消
            </KunButton>
            <KunButton
              color="primary"
              onPress={handleUpdateFeedback}
              isPending={updating}
            >
              标记为已处理
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}
