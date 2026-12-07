'use client'

import { useState } from 'react'
import {
  Button,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Textarea,
  useDisclosure
} from '@heroui/react'
import { kunFetchPut } from '~/utils/kunFetch'
import type { AdminCreator } from '~/types/api/admin'
import type { CreatorApplicationStatus } from '~/constants/ticket'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'

interface Props {
  creator: AdminCreator
  onUpdate: (creatorId: number, status: CreatorApplicationStatus) => void
}

export const ActionButton = ({ creator, onUpdate }: Props) => {
  const [approving, setApproving] = useState(false)
  const {
    isOpen: isOpenApprove,
    onOpen: onOpenApprove,
    onClose: onCloseApprove
  } = useDisclosure()
  const handleApprove = async () => {
    setApproving(true)
    try {
      const res = await kunFetchPut<KunResponse<{}>>('/admin/creator/approve', {
        applicationId: creator.id
      })
      kunErrorHandler(res, () => {
        toast.success('同意申请成功!')
        onCloseApprove()
        onUpdate(creator.id, 'approved')
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      setApproving(false)
    }
  }

  const [reason, setReason] = useState('')
  const [declining, serDeclining] = useState(false)
  const {
    isOpen: isOpenDecline,
    onOpen: onOpenDecline,
    onClose: onCloseDecline
  } = useDisclosure()
  const handleDecline = async () => {
    serDeclining(true)
    try {
      const res = await kunFetchPut<KunResponse<{}>>('/admin/creator/decline', {
        applicationId: creator.id,
        reason
      })
      kunErrorHandler(res, () => {
        toast.success('拒绝申请成功!')
        onCloseDecline()
        onUpdate(creator.id, 'declined')
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      serDeclining(false)
    }
  }

  return (
    <div className="flex gap-2">
      <Button size="sm" color="success" onPress={onOpenApprove}>
        同意该申请
      </Button>
      <Button size="sm" color="danger" onPress={onOpenDecline}>
        拒绝该申请
      </Button>

      <Modal isOpen={isOpenApprove} onClose={onCloseApprove}>
        <ModalContent>
          <ModalHeader>同意申请人</ModalHeader>
          <ModalBody>
            您确定要同意该申请吗, 这将会将该用户设置为创作者,
            并且开放该用户的上传资源权限
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={onCloseApprove}>
              取消
            </Button>
            <KunButton
              color="primary"
              onPress={handleApprove}
              isPending={approving}
            >
              同意
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={isOpenDecline} onClose={onCloseDecline}>
        <ModalContent>
          <ModalHeader>拒绝申请人</ModalHeader>
          <ModalBody>
            <Textarea
              label="请填写拒绝原因"
              placeholder="请提供拒绝原因以便申请人进行更改..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              isRequired
            />
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={onCloseDecline}>
              取消
            </Button>
            <KunButton
              color="danger"
              onPress={handleDecline}
              isDisabled={!reason.trim()}
              isPending={declining}
            >
              拒绝
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  )
}
