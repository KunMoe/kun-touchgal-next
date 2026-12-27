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
import { kunFetchDelete, kunFetchGet, kunFetchPut } from '~/utils/kunFetch'
import type { AdminRating } from '~/types/api/admin'
import toast from 'react-hot-toast'
import { RATING_STATUS } from '~/constants/contentStatus'
import { KunButton } from '~/components/ui/Button'

interface Props {
  initialRating: AdminRating
  onUpdated?: (rating: AdminRating) => void
  onDeleted?: (ratingId: number) => void
}

export const RatingEdit = ({ initialRating, onUpdated, onDeleted }: Props) => {
  const {
    isOpen: isOpenDelete,
    onOpen: onOpenDelete,
    onClose: onCloseDelete
  } = useDisclosure()
  const [deleting, setDeleting] = useState(false)
  const handleDeleteRating = async () => {
    setDeleting(true)
    try {
      const res = await kunFetchDelete('/admin/rating', {
        ratingIds: String(initialRating.id)
      })
      if (typeof res === 'string') {
        toast.error(res)
      } else {
        onCloseDelete()
        toast.success('评价删除成功')
        onDeleted?.(initialRating.id)
      }
    } finally {
      setDeleting(false)
    }
  }

  const isHidden = initialRating.status === RATING_STATUS.hidden
  const [hiding, setHiding] = useState(false)
  const handleUpdateStatus = async (
    status: typeof RATING_STATUS.public | typeof RATING_STATUS.hidden
  ) => {
    setHiding(true)
    try {
      const res = await kunFetchPut('/admin/rating/shadow-ban', {
        ratingId: initialRating.id,
        status
      })
      if (typeof res === 'string') {
        toast.error(res)
      } else {
        toast.success(
          status === RATING_STATUS.public ? '已恢复该评价' : '已隐藏该评价'
        )
        onUpdated?.({ ...initialRating, status })
      }
    } finally {
      setHiding(false)
    }
  }

  const {
    isOpen: isOpenEdit,
    onOpen: onOpenEdit,
    onClose: onCloseEdit
  } = useDisclosure()
  const [editContent, setEditContent] = useState('')
  const [updating, setUpdating] = useState(false)
  const [fetchingFull, setFetchingFull] = useState(false)
  const handleOpenEdit = async () => {
    setFetchingFull(true)
    try {
      const res = await kunFetchGet('/admin/rating/full', {
        ratingId: initialRating.id
      })
      if (typeof res === 'string') {
        toast.error(res)
      } else {
        setEditContent(res.shortSummary)
        onOpenEdit()
      }
    } finally {
      setFetchingFull(false)
    }
  }
  const handleUpdateRating = async () => {
    if (!editContent.trim()) {
      toast.error('评价内容不可为空')
      return
    }
    setUpdating(true)
    try {
      const res = await kunFetchPut('/admin/rating', {
        ratingId: initialRating.id,
        shortSummary: editContent.trim()
      })
      if (typeof res === 'string') {
        toast.error(res)
      } else {
        onCloseEdit()
        setEditContent('')
        toast.success('更新评价成功!')
        // 与服务端列表一致: 展示 233 字截断预览
        onUpdated?.({
          ...initialRating,
          shortSummary: editContent.trim().slice(0, 233)
        })
      }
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
            aria-label="评价操作菜单"
            size="sm"
            variant="light"
          >
            <MoreVertical size={16} />
          </KunButton>
        </DropdownTrigger>
        <DropdownMenu>
          <DropdownItem
            key="edit"
            isDisabled={fetchingFull}
            onPress={handleOpenEdit}
          >
            编辑
          </DropdownItem>
          <DropdownItem
            key="hidden"
            className="text-warning"
            color="warning"
            isDisabled={hiding}
            onPress={() =>
              handleUpdateStatus(
                isHidden ? RATING_STATUS.public : RATING_STATUS.hidden
              )
            }
          >
            {isHidden ? '取消隐藏' : '隐藏'}
          </DropdownItem>
          <DropdownItem
            key="delete"
            className="text-danger"
            color="danger"
            onPress={onOpenDelete}
          >
            删除
          </DropdownItem>
        </DropdownMenu>
      </Dropdown>

      <Modal
        isOpen={isOpenEdit}
        onClose={onCloseEdit}
        placement="center"
        isDismissable={false}
        isKeyboardDismissDisabled={true}
      >
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">编辑评价</ModalHeader>
          <ModalBody>
            <Textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              minRows={2}
              maxRows={8}
            />
          </ModalBody>
          <ModalFooter>
            <KunButton
              variant="light"
              onPress={() => {
                setEditContent('')
                onCloseEdit()
              }}
            >
              取消
            </KunButton>
            <KunButton
              color="danger"
              onPress={handleUpdateRating}
              isPending={updating}
            >
              确定
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={isOpenDelete} onClose={onCloseDelete} placement="center">
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">删除评价</ModalHeader>
          <ModalBody>
            <p>您确定要删除这条评价吗, 该操作不可撤销</p>
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onCloseDelete}>
              取消
            </KunButton>
            <KunButton
              color="danger"
              onPress={handleDeleteRating}
              isPending={deleting}
            >
              删除
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}
