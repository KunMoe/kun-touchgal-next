'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Trash2 } from 'lucide-react'
import { kunFetchDelete, kunFetchGet } from '~/utils/kunFetch'
import { errorReporter } from '~/utils/kunErrorHandler'
import { useKunKeyedQuery } from '~/hooks/useKunKeyedQuery'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { DELETED_USER_NAME } from '~/constants/user'
import type {
  AdminUser,
  AdminUserDeletionCollateral,
  AdminUserDeletionRemaining
} from '~/types/api/admin'
import { KunButton } from '~/components/ui/Button'

interface Props {
  user: AdminUser
  // 一次没删完时账号已被封禁, 用它就地更新这一行的状态
  onUpdated?: (user: AdminUser) => void
  onDeleted?: (uid: number) => void
}

const PURGED_LABEL: Record<
  keyof AdminUserDeletionRemaining,
  (count: number) => string
> = {
  'patch.user_id': (count) => `Galgame ${count} 个`,
  'patch_resource.user_id': (count) => `资源 ${count} 条`,
  'patch_comment.user_id': (count) => `评论 ${count} 条`,
  'patch_rating.user_id': (count) => `评价 ${count} 条`
}

// 会被连带删掉的别人的内容
const COLLATERAL_LABEL: Record<
  keyof AdminUserDeletionCollateral,
  (count: number) => string
> = {
  resource: (count) => `资源 ${count} 条`,
  comment: (count) => `评论 ${count} 条`,
  rating: (count) => `评价 ${count} 条`,
  favorite: (count) => `收藏 ${count} 次`
}

// 按标签表的顺序列出不为 0 的几类
const describeCounts = <K extends string>(
  labels: Record<K, (count: number) => string>,
  counts: Partial<Record<K, number>>
) =>
  (Object.keys(labels) as K[])
    .filter((key) => counts[key])
    .map((key) => labels[key](counts[key] ?? 0))
    .join('、')

interface DialogProps {
  user: AdminUser
  deleting: boolean
  remaining: AdminUserDeletionRemaining | null
  // 第几次统计, 变了就重新统计
  previewAttempt: number
  onRecount: () => void
  onConfirm: () => Promise<void>
  onClose: () => void
}

// 写在 <Modal> 里, 弹窗每次打开重新挂载: 打开一次统计一次
const UserDeleteDialog = ({
  user,
  deleting,
  remaining,
  previewAttempt,
  onRecount,
  onConfirm,
  onClose
}: DialogProps) => {
  // 确认之前先给出要删掉多少内容 (该用户名下的, 与被连带删掉的别人的), 没统计出来不给删
  // (点下去就封禁并开始删)。续删时还剩多少由上一次删除的应答给出, 不再统计
  const preview = useKunKeyedQuery({
    key: previewAttempt,
    enabled: !remaining,
    fetch: () => kunFetchGet('/admin/user/deletion', { uid: user.id })
  })
  // 重新统计的那一帧 hook 还报着上一次的结果: 只认属于这一次的
  const counted =
    preview.status === 'ready' && preview.dataKey === previewAttempt
      ? preview.data
      : null
  const failed = preview.status === 'error'
  const own = counted ? describeCounts(PURGED_LABEL, counted.remaining) : ''
  const collateral = counted
    ? describeCounts(COLLATERAL_LABEL, counted.collateral)
    : ''
  const previewText = () => {
    if (!counted) {
      return '正在统计该用户名下的内容...'
    }
    return own
      ? `该用户名下现有 ${own}`
      : '该用户名下没有 Galgame、资源、评论或评价'
  }

  return (
    <ModalContent>
      <ModalHeader>删除用户: {user.name}</ModalHeader>
      <ModalBody>
        <div>
          <h2 className="text-2xl text-danger">严重警告</h2>
          <p>您确定要永久删除用户 {user.name} 吗?</p>
          <p>
            将删除该用户建档的全部 Galgame (连同其他人在这些 Galgame 下的内容),
            以及该用户的全部资源、评论与评价
            (连同其他人在这些资源下的评论、对这些评论的回复), 该操作不可撤销
          </p>
          {!remaining && (
            <KunListRegion>
              {failed ? (
                <KunListError
                  message={`没能统计该用户名下的内容 (${preview.error})`}
                  onRetry={onRecount}
                />
              ) : (
                <div role="status">
                  <p className={own ? 'text-danger' : undefined}>
                    {previewText()}
                  </p>
                  {collateral && (
                    <p className="text-danger">
                      还会一并删除其他用户的 {collateral}
                    </p>
                  )}
                </div>
              )}
            </KunListRegion>
          )}
          <p>
            该用户创建的标签、会社、审核黑名单规则与管理日志会保留,
            创建者显示为「{DELETED_USER_NAME}」
          </p>
          {remaining && (
            <p className="text-warning">
              已封禁该用户并删除了一部分内容, 还剩{' '}
              {describeCounts(PURGED_LABEL, remaining)}, 请点击「继续删除」
            </p>
          )}
        </div>
      </ModalBody>
      <ModalFooter>
        <KunButton variant="light" onPress={onClose}>
          取消
        </KunButton>
        <KunButton
          color="danger"
          isPending={deleting}
          isDisabled={!remaining && !counted}
          onPress={onConfirm}
        >
          {remaining ? '继续删除' : '永久删除用户'}
        </KunButton>
      </ModalFooter>
    </ModalContent>
  )
}

export const UserDelete = ({ user, onUpdated, onDeleted }: Props) => {
  const { isOpen, onOpen, onClose } = useDisclosure()
  const [deleting, setDeleting] = useState(false)
  // 内容多的账号一次请求删不完: 服务端已封禁该用户、删了一部分, 弹窗保持打开, 再点一次续上
  const [remaining, setRemaining] = useState<AdminUserDeletionRemaining | null>(
    null
  )
  // 弹窗里的计数是第几次统计的: 统计失败后的「重试」与失败的删除请求各推进一次
  const [previewAttempt, setPreviewAttempt] = useState(0)
  const recount = () => setPreviewAttempt((attempt) => attempt + 1)
  const handleUpdateUserInfo = async () => {
    setDeleting(true)
    try {
      const res = await kunFetchDelete('/admin/user', { uid: user.id })
      if (typeof res === 'string') {
        // 失败时弹窗不关, 可以再点一次。失败可能发生在封禁并删掉一部分之后, 弹窗里的数 (含上一次
        // 报告的「还剩」) 已经不准: 回到统计, 重新数一次
        toast.error(res)
        setRemaining(null)
        recount()
        return
      }
      if (!res.done) {
        setRemaining(res.remaining)
        onUpdated?.({ ...user, status: 2 })
        return
      }
      toast.success('永久删除用户成功')
      onDeleted?.(user.id)
      onClose()
    } catch (error) {
      errorReporter(error)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <KunButton
        isIconOnly
        aria-label="永久删除用户"
        size="sm"
        color="danger"
        variant="light"
        onPress={onOpen}
      >
        <Trash2 size={16} />
      </KunButton>

      <Modal size="2xl" isOpen={isOpen} onClose={onClose}>
        <UserDeleteDialog
          user={user}
          deleting={deleting}
          remaining={remaining}
          previewAttempt={previewAttempt}
          onRecount={recount}
          onConfirm={handleUpdateUserInfo}
          onClose={onClose}
        />
      </Modal>
    </>
  )
}
