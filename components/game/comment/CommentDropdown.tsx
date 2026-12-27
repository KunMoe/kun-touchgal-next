'use client'

import { SetStateAction, useState } from 'react'
import {
  Dropdown,
  DropdownMenu,
  DropdownTrigger,
  DropdownItem
} from '~/components/ui/Dropdown'
import { Switch } from '~/components/ui/Switch'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Textarea } from '~/components/ui/Textarea'
import {
  EyeOff,
  MoreHorizontal,
  Pencil,
  Trash2,
  TriangleAlert
} from 'lucide-react'
import { KunMarkdownEditor } from '~/components/kun/editor/MarkdownEditor'
import {
  kunFetchDelete,
  kunFetchGet,
  kunFetchPost,
  kunFetchPut
} from '~/utils/kunFetch'
import toast from 'react-hot-toast'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { useUserStore } from '~/store/userStore'
import { can } from '~/constants/permission'
import { replaceComment } from './replaceComment'
import type { GameComment } from '~/types/api/game'
import { isPendingStatus } from '~/constants/contentStatus'
import { KunButton } from '~/components/ui/Button'

interface Props {
  comment: GameComment
  setComments: (comments: SetStateAction<GameComment[]>) => void
  onDeleted: (comment: GameComment) => void
}

export const CommentDropdown = ({ comment, setComments, onDeleted }: Props) => {
  const user = useUserStore((state) => state.user)
  const isPending = isPendingStatus('comment', comment.status)

  const [editContent, setEditContent] = useState('')
  const [editIsSpoiler, setEditIsSpoiler] = useState(false)
  const [updating, setUpdating] = useState(false)
  const {
    isOpen: isOpenEdit,
    onOpen: onOpenEdit,
    onClose: onCloseEdit
  } = useDisclosure()
  const handleStartEdit = async () => {
    const res = await kunFetchGet('/game/comment/markdown', {
      commentId: comment.id
    })
    if (typeof res === 'string') {
      toast.error(res)
      return
    } else {
      setEditContent(res.content)
      setEditIsSpoiler(res.isSpoiler ?? comment.isSpoiler ?? false)
      onOpenEdit()
    }
  }
  const handleUpdateComment = async (commentId: number) => {
    if (!editContent.trim()) {
      toast.error('评论内容不可为空')
      return
    }

    setUpdating(true)
    const res = await kunFetchPut('/game/comment', {
      commentId,
      content: editContent.trim(),
      isSpoiler: editIsSpoiler
    })
    kunErrorHandler(res, (data) => {
      setEditContent('')
      // 响应与评论分页同形 (含状态), 整条换进树里; 在途时翻走了就不动现在这一页
      setComments((prev) => replaceComment(prev, data))
      onCloseEdit()
      // 编辑被预审拦下时评论转为待审核、别人暂时看不到, 不能只说更新成功
      toast.success(
        isPendingStatus('comment', data.status)
          ? '评论已更新，正在审核中，通过前仅你和管理员可见'
          : '更新评论成功!'
      )
    })

    setUpdating(false)
  }

  const {
    isOpen: isOpenDelete,
    onOpen: onOpenDelete,
    onClose: onCloseDelete
  } = useDisclosure()
  const [deleting, setDeleting] = useState(false)
  const handleDeleteComment = async () => {
    setDeleting(true)
    const res = await kunFetchDelete('/game/comment', {
      commentId: comment.id
    })
    kunErrorHandler(res, () => {
      onCloseDelete()
      onDeleted(comment)
      toast.success('评论删除成功')
    })
    setDeleting(false)
  }

  const {
    isOpen: isOpenReport,
    onOpen: onOpenReport,
    onClose: onCloseReport
  } = useDisclosure()
  const [reportValue, setReportValue] = useState('')
  const [reporting, setReporting] = useState(false)
  const handleSubmitReport = async () => {
    setReporting(true)
    const res = await kunFetchPost('/game/comment/report', {
      commentId: comment.id,
      gameId: comment.gameId,
      content: reportValue
    })
    // 失败时弹窗不关, 可以直接重试
    if (typeof res === 'string') {
      toast.error(res)
    } else {
      setReportValue('')
      toast.success('提交举报成功')
      onCloseReport()
    }
    setReporting(false)
  }

  return (
    <>
      <Dropdown>
        <DropdownTrigger>
          <KunButton
            variant="light"
            isIconOnly
            aria-label="Galgame 评论操作"
            className="text-default-400"
          >
            <MoreHorizontal className="size-4" />
          </KunButton>
        </DropdownTrigger>
        <DropdownMenu
          aria-label="Comment actions"
          disabledKeys={
            isPending
              ? ['edit', 'delete', 'report']
              : user.uid !== comment.userId && !can(user, 'content.moderateAny')
                ? ['edit', 'delete']
                : ['report']
          }
        >
          <DropdownItem
            key="edit"
            color="default"
            startContent={<Pencil className="size-4" />}
            onPress={handleStartEdit}
          >
            编辑评论
          </DropdownItem>
          <DropdownItem
            key="delete"
            className="text-danger"
            color="danger"
            startContent={<Trash2 className="size-4" />}
            onPress={onOpenDelete}
          >
            删除评论
          </DropdownItem>
          <DropdownItem
            key="report"
            startContent={<TriangleAlert className="size-4" />}
            onPress={onOpenReport}
          >
            举报评论
          </DropdownItem>
        </DropdownMenu>
      </Dropdown>

      <Modal
        isOpen={isOpenEdit}
        onClose={onCloseEdit}
        size="2xl"
        isDismissable={false}
        isKeyboardDismissDisabled={true}
      >
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">
            重新编辑评论
          </ModalHeader>
          <ModalBody>
            <KunMarkdownEditor
              value={editContent}
              onChange={setEditContent}
              minHeight={160}
            />
            <Switch
              isSelected={editIsSpoiler}
              onValueChange={setEditIsSpoiler}
              color="warning"
              size="sm"
              thumbIcon={<EyeOff className="size-3" />}
            >
              <span className="text-sm text-default-600">剧透评论</span>
            </Switch>
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onCloseEdit}>
              取消
            </KunButton>
            <KunButton
              color="primary"
              onPress={() => handleUpdateComment(comment.id)}
              isPending={updating}
            >
              保存
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={isOpenDelete} onClose={onCloseDelete} placement="center">
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">删除评论</ModalHeader>
          <ModalBody>
            <p>
              您确定要删除这条评论吗, 这将会删除该评论,
              以及所有回复该评论的评论, 该操作不可撤销
            </p>
            <p className="pl-4 border-l-4 border-primary-500">
              {comment.contentPreview ?? ''}
            </p>
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onCloseDelete}>
              取消
            </KunButton>
            <KunButton
              color="danger"
              onPress={handleDeleteComment}
              isPending={deleting}
            >
              删除
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal
        isOpen={isOpenReport}
        onClose={onCloseReport}
        placement="center"
        scrollBehavior="inside"
      >
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">举报评论</ModalHeader>
          <ModalBody className="gap-4">
            {comment.contentPreview && (
              <div className="rounded-xl bg-default-100 px-3 py-2 text-xs leading-5 text-default-600 line-clamp-2">
                {comment.contentPreview}
              </div>
            )}
            <Textarea
              label="举报原因"
              isRequired
              placeholder="请详细说明举报原因"
              minRows={3}
              value={reportValue}
              onChange={(e) => setReportValue(e.target.value)}
            />
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onCloseReport}>
              取消
            </KunButton>
            <KunButton
              color="primary"
              onPress={handleSubmitReport}
              isPending={reporting}
            >
              提交
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}
