'use client'

import { useState } from 'react'
import { Edit2 } from 'lucide-react'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { Textarea } from '~/components/ui/Textarea'
import { useDisclosure } from '~/components/ui/useDisclosure'
import toast from 'react-hot-toast'
import { EditResourceDialog } from '~/components/patch/resource/edit/EditResourceDialog'
import { kunFetchPut } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import type { AdminResource } from '~/types/api/admin'
import type { PatchResource } from '~/types/api/patch'
import { KunButton } from '~/components/ui/Button'

interface Props {
  resource: AdminResource
  onResourceUpdated?: (resource: PatchResource) => void
  onResourceResolved?: (resourceId: number) => void
}

export const ResourceApprovalButton = ({
  resource,
  onResourceUpdated,
  onResourceResolved
}: Props) => {
  const [approving, setApproving] = useState(false)
  const {
    isOpen: isOpenEdit,
    onOpen: onOpenEdit,
    onClose: onCloseEdit
  } = useDisclosure()
  const {
    isOpen: isOpenApprove,
    onOpen: onOpenApprove,
    onClose: onCloseApprove
  } = useDisclosure()

  const handleApprove = async () => {
    setApproving(true)
    try {
      const res = await kunFetchPut('/admin/resource-apply/approve', {
        resourceId: resource.id
      })
      kunErrorHandler(res, () => {
        toast.success('已通过该资源的发布申请')
        onCloseApprove()
        onResourceResolved?.(resource.id)
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      setApproving(false)
    }
  }

  const [reason, setReason] = useState('')
  const [declining, setDeclining] = useState(false)
  const {
    isOpen: isOpenDecline,
    onOpen: onOpenDecline,
    onClose: onCloseDecline
  } = useDisclosure()

  const handleDecline = async () => {
    setDeclining(true)
    try {
      const res = await kunFetchPut('/admin/resource-apply/decline', {
        resourceId: resource.id,
        reason
      })
      kunErrorHandler(res, () => {
        toast.success('已拒绝该资源的发布申请')
        onCloseDecline()
        onResourceResolved?.(resource.id)
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      setDeclining(false)
    }
  }

  return (
    <div className="flex gap-2">
      <KunButton
        size="sm"
        variant="flat"
        startContent={<Edit2 size={14} />}
        onPress={onOpenEdit}
      >
        编辑
      </KunButton>
      <KunButton size="sm" color="success" onPress={onOpenApprove}>
        同意发布
      </KunButton>
      <KunButton size="sm" color="danger" onPress={onOpenDecline}>
        拒绝发布
      </KunButton>

      <Modal
        size="3xl"
        isOpen={isOpenEdit}
        onClose={onCloseEdit}
        scrollBehavior="outside"
        isDismissable={false}
        isKeyboardDismissDisabled={true}
      >
        <EditResourceDialog
          onClose={onCloseEdit}
          resource={resource}
          onSuccess={(updatedResource) => {
            onResourceUpdated?.(updatedResource)
            onCloseEdit()
          }}
          type="admin"
        />
      </Modal>

      <Modal isOpen={isOpenApprove} onClose={onCloseApprove}>
        <ModalContent>
          <ModalHeader>确认同意发布</ModalHeader>
          <ModalBody>
            确认要通过该资源的首次发布申请吗？通过后资源将对所有用户可见。
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onCloseApprove}>
              取消
            </KunButton>
            <KunButton
              color="primary"
              onPress={handleApprove}
              isPending={approving}
            >
              确认通过
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal
        isOpen={isOpenDecline}
        onClose={onCloseDecline}
        placement="center"
        scrollBehavior="inside"
      >
        <ModalContent>
          <ModalHeader>拒绝该资源发布</ModalHeader>
          <ModalBody className="gap-4">
            <Textarea
              label="拒绝原因"
              placeholder="请填写拒绝该资源发布的具体原因，将会通知到上传用户..."
              minRows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              isRequired
            />
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onCloseDecline}>
              取消
            </KunButton>
            <KunButton
              color="danger"
              onPress={handleDecline}
              isDisabled={!reason.trim()}
              isPending={declining}
            >
              确认拒绝
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  )
}
