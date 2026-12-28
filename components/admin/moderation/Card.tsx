'use client'

import { Checkbox } from '~/components/ui/Checkbox'
import { Avatar } from '~/components/ui/Avatar'
import { Card, CardBody } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import toast from 'react-hot-toast'
import { kunFetchPut } from '~/utils/kunFetch'
import {
  buildCommentLink,
  buildRatingLink,
  buildResourceDetailPath
} from '~/utils/game/gameLink'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import {
  MODERATION_CONTENT_TYPE_MAP,
  MODERATION_REJECT_CODE_MAP,
  MODERATION_TASK_STATUS_MAP,
  formatModerationFailureKind
} from '~/constants/moderation'
import type { AdminModerationTask } from '~/types/api/admin'
import { KunButton } from '~/components/ui/Button'
import { KunLinkButton } from '~/components/ui/LinkButton'

const KunImageLightbox = dynamic(
  () =>
    import('~/components/kun/image-viewer/ImageLightbox').then(
      (mod) => mod.KunImageLightbox
    ),
  { ssr: false }
)

const statusColorMap: Record<
  string,
  'warning' | 'success' | 'danger' | 'secondary' | 'default'
> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  manual: 'secondary',
  superseded: 'default'
}

// 评论 / 评价与站内信用同一个构造器 (资源评论指向资源详情页); 资源刻意不用站内信的
// ?tab=resources 列表锚点, 直达资源详情页 —— 审核要看的是这一条资源的完整内容, 可见性口径
// 与列表同为 getResourceVisibilityWhere, 不会多出 404
const buildContentLink = (task: AdminModerationTask) => {
  if (task.contentId === null || !task.game) {
    return null
  }
  const { uniqueId } = task.game
  switch (task.contentType) {
    case 'comment':
      return buildCommentLink(
        uniqueId,
        task.contentId,
        task.commentResourceId ?? null
      )
    case 'rating':
      return buildRatingLink(uniqueId, task.contentId)
    case 'resource':
      return buildResourceDetailPath(uniqueId, task.contentId)
    default:
      return null
  }
}

// 灰度 (dry_run) 任务只记录 AI 裁决不落内容, 供 AI/人工对照遥测; 改判会覆盖
// model/tokens/reviewed 元数据, 永远不可人工裁决 (单条卡片按钮同样不渲染)
export const canReviewModerationTask = (task: AdminModerationTask) =>
  (task.status === 'pending' || task.status === 'manual') && !task.dryRun

// 仅审核失败转人工的任务可重试; verdict 非空为 AI 拿不准 (m=1) 转人工
export const canRetryModerationTask = (task: AdminModerationTask) =>
  task.status === 'manual' && task.verdict == null && !task.dryRun

interface Props {
  task: AdminModerationTask
  isSelected: boolean
  isSelectionDisabled: boolean
  onSelectionChange: (isSelected: boolean) => void
  onTaskUpdated: (taskId: number, patch: Partial<AdminModerationTask>) => void
  onAddBlacklist: (pattern: string) => void
}

export const ModerationTaskCard = ({
  task,
  isSelected,
  isSelectionDisabled,
  onSelectionChange,
  onTaskUpdated,
  onAddBlacklist
}: Props) => {
  const [reviewing, setReviewing] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [pendingApprove, setPendingApprove] = useState(false)
  const [isAvatarLightboxOpen, setIsAvatarLightboxOpen] = useState(false)
  const { isOpen, onOpen, onClose } = useDisclosure()

  const openReviewModal = (approve: boolean) => {
    setPendingApprove(approve)
    onOpen()
  }

  const handleReview = async () => {
    setReviewing(true)
    try {
      const res = await kunFetchPut('/admin/moderation/review', {
        taskId: task.id,
        approve: pendingApprove
      })
      if (typeof res === 'string') {
        toast.error(res)
        return
      }
      toast.success(pendingApprove ? '已改判为通过' : '已改判为拒绝')
      onClose()
      onTaskUpdated(task.id, {
        status: pendingApprove ? 'approved' : 'rejected',
        rejectCode: '',
        failureKind: '',
        // 与服务端落库一致: 改判拒绝写入固定原因, model 记为 admin; Token 用量不动
        // (保留 AI 阶段记下的用量)
        rejectReason: pendingApprove ? '' : '经人工复核为违规内容',
        model: 'admin'
      })
    } finally {
      setReviewing(false)
    }
  }

  const handleRetry = async () => {
    setRetrying(true)
    try {
      const res = await kunFetchPut('/admin/moderation/retry', {
        taskId: task.id
      })
      if (typeof res === 'string') {
        toast.error(res)
        return
      }
      toast.success('已重新加入审核队列')
      // 与服务端 requeue 一致: 清掉上次拒绝原因与失败类别, 两份失败预算清零
      onTaskUpdated(task.id, {
        status: 'pending',
        rejectReason: '',
        retry: 0,
        deferCount: 0,
        failureKind: ''
      })
    } finally {
      setRetrying(false)
    }
  }

  const canReview = canReviewModerationTask(task)
  const canRetry = canRetryModerationTask(task)

  const contentLink = buildContentLink(task)

  // 优先用永久留档; 留档功能上线前的旧任务回退 pending 链接 (裁决后可能已失效)
  const avatarSrc =
    task.contentType === 'avatar'
      ? task.payload.archiveLink || task.payload.pendingLink
      : undefined

  return (
    <>
      <Card className={isSelected ? 'ring-2 ring-primary-300' : undefined}>
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {canReview && (
              <Checkbox
                aria-label={`选择审核任务 ${task.id}`}
                isDisabled={isSelectionDisabled}
                isSelected={isSelected}
                onValueChange={onSelectionChange}
              />
            )}
            <Chip color="primary" variant="flat" size="sm">
              {MODERATION_CONTENT_TYPE_MAP[task.contentType] ??
                task.contentType}
            </Chip>
            <Chip
              color={statusColorMap[task.status] ?? 'default'}
              variant="flat"
              size="sm"
            >
              {MODERATION_TASK_STATUS_MAP[task.status] ?? task.status}
            </Chip>
            {task.dryRun && (
              <Chip color="secondary" variant="flat" size="sm">
                灰度
              </Chip>
            )}
            {task.failureKind && (
              <Chip color="warning" variant="flat" size="sm">
                {formatModerationFailureKind(task.failureKind)}
              </Chip>
            )}
            {task.rejectCode && (
              <Chip color="danger" variant="flat" size="sm">
                {MODERATION_REJECT_CODE_MAP[task.rejectCode] ?? task.rejectCode}
              </Chip>
            )}
            <span className="text-sm text-default-500">
              #{task.id} · <KunTimeAgo date={task.created} />
            </span>
            {contentLink && (
              <KunLinkButton
                href={contentLink}
                target="_blank"
                size="sm"
                color="primary"
                variant="flat"
                className="ml-auto"
                startContent={<ExternalLink className="size-4" />}
              >
                查看内容
              </KunLinkButton>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Avatar
              src={task.user.avatar}
              size="sm"
              showFallback
              name={task.user.name.charAt(0).toUpperCase()}
            />
            <span className="text-sm">{task.user.name}</span>
            {task.contentId && (
              <span className="text-sm text-default-500">
                内容 ID: {task.contentId}
              </span>
            )}
            {task.game && (
              <span className="text-sm text-default-500">
                所属游戏:{' '}
                <Link
                  className="text-primary-500"
                  href={`/${task.game.uniqueId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  prefetch={false}
                >
                  {task.game.name}
                </Link>
              </span>
            )}
          </div>

          {avatarSrc ? (
            // 卡片内圆形裁切只作缩略, 点开灯箱看未裁切的原图 (留档为 256px 内的原比例)
            <button
              type="button"
              aria-label="查看送审头像大图"
              className="block size-16 cursor-zoom-in rounded-full"
              onClick={() => setIsAvatarLightboxOpen(true)}
            >
              <img
                src={avatarSrc}
                alt="送审头像"
                className="size-16 rounded-full object-cover"
              />
            </button>
          ) : (
            <p className="whitespace-pre-wrap break-all rounded-lg bg-default-100 p-2 text-sm">
              {task.payload.text || '(无文本)'}
            </p>
          )}

          {task.rejectReason && (
            <p className="text-sm text-danger">原因: {task.rejectReason}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-default-600">
              {task.model ? `模型: ${task.model} · ` : ''}
              Token: {task.tokensIn} 入 / {task.tokensOut} 出
              {task.retry > 0 ? ` · 重试 ${task.retry} 次` : ''}
              {task.deferCount > 0 ? ` · 推迟 ${task.deferCount} 次` : ''}
            </span>
            <div className="flex gap-2">
              {task.contentType !== 'avatar' && task.payload.text && (
                <KunButton
                  size="sm"
                  variant="flat"
                  onPress={() => onAddBlacklist(task.payload.text ?? '')}
                >
                  加入黑名单
                </KunButton>
              )}
              {canRetry && (
                <KunButton
                  size="sm"
                  color="warning"
                  variant="flat"
                  isPending={retrying}
                  onPress={handleRetry}
                >
                  重试
                </KunButton>
              )}
              {canReview && (
                <>
                  <KunButton
                    size="sm"
                    color="success"
                    variant="flat"
                    onPress={() => openReviewModal(true)}
                  >
                    改判通过
                  </KunButton>
                  <KunButton
                    size="sm"
                    color="danger"
                    variant="flat"
                    onPress={() => openReviewModal(false)}
                  >
                    改判拒绝
                  </KunButton>
                </>
              )}
            </div>
          </div>
        </CardBody>
      </Card>

      {avatarSrc && isAvatarLightboxOpen && (
        <KunImageLightbox
          open
          slides={[{ src: avatarSrc }]}
          onClose={() => setIsAvatarLightboxOpen(false)}
        />
      )}

      <Modal isOpen={isOpen} onClose={onClose} placement="center">
        <ModalContent>
          <ModalHeader>
            {pendingApprove ? '改判为通过' : '改判为拒绝'}
          </ModalHeader>
          <ModalBody>
            确定要将任务 #{task.id} 改判为
            {pendingApprove ? '通过' : '拒绝'}吗? 改判会立即对用户内容生效
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onClose}>
              取消
            </KunButton>
            <KunButton
              color={pendingApprove ? 'success' : 'danger'}
              isPending={reviewing}
              onPress={handleReview}
            >
              {pendingApprove ? '确认改判通过' : '确认改判拒绝'}
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}
