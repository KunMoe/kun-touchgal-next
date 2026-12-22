'use client'

import { useState } from 'react'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { kunFetchPost } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { KunButton } from '~/components/ui/Button'

interface Props {
  uid: number
  name: string
  isOpen: boolean
  onClose: () => void
  onUnfollowed?: () => void
}

// 取消关注的确认弹窗, 确认后自己发请求, 成功才关
export const UnfollowDialog = ({
  uid,
  name,
  isOpen,
  onClose,
  onUnfollowed
}: Props) => {
  const [unfollowing, setUnfollowing] = useState(false)

  const handleUnfollow = async () => {
    setUnfollowing(true)
    try {
      const res = await kunFetchPost('/user/follow/unfollow', {
        uid
      })
      kunErrorHandler(res, () => {
        onUnfollowed?.()
        onClose()
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      setUnfollowing(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} placement="center">
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">取消关注</ModalHeader>
        <ModalBody>
          <p>您确定要取消关注 {name} 吗?</p>
        </ModalBody>
        <ModalFooter>
          <KunButton variant="light" onPress={onClose}>
            取消
          </KunButton>
          <KunButton
            color="danger"
            onPress={handleUnfollow}
            isPending={unfollowing}
          >
            取消关注
          </KunButton>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
