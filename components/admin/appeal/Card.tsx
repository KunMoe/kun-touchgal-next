'use client'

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
import { ExternalLink } from 'lucide-react'
import toast from 'react-hot-toast'
import { kunFetchPut } from '~/utils/kunFetch'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { KunAppealPayload } from '~/components/kun/AppealPayload'
import { withUnchangedFields } from '~/utils/appealPayload'
import { APPEAL_OUTCOME_MESSAGE, APPEAL_STATUS_MAP } from '~/constants/appeal'
import { MODERATION_CONTENT_TYPE_MAP } from '~/constants/moderation'
import type { AdminAppealItem } from '~/types/api/appeal'
import { KunButton } from '~/components/ui/Button'
import { KunLinkButton } from '~/components/ui/LinkButton'

const statusColorMap: Record<string, 'warning' | 'success' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger'
}

interface Props {
  appeal: AdminAppealItem
  onHandled: (appealId: number, nextStatus: string) => void
}

export const AppealCard = ({ appeal, onHandled }: Props) => {
  const [handling, setHandling] = useState(false)
  const { isOpen, onOpen, onClose } = useDisclosure()

  const handle = async (approve: boolean) => {
    setHandling(true)
    try {
      const res = await kunFetchPut('/admin/appeal', {
        appealId: appeal.id,
        approve
      })
      if (typeof res === 'string') {
        toast.error(res)
        return
      }
      toast.success(APPEAL_OUTCOME_MESSAGE[res.outcome])
      onClose()
      onHandled(appeal.id, approve ? 'approved' : 'rejected')
    } finally {
      setHandling(false)
    }
  }

  const contentLabel = MODERATION_CONTENT_TYPE_MAP[appeal.contentType] ?? '内容'
  // 内容还在但已被恢复: 通过必然失败, 拒绝只关闭申诉。已处理的申诉不看内容现在的状态
  const isRestored =
    appeal.status === 'pending' && !!appeal.original && !appeal.contentHidden

  // 只跳游戏条目, 不带内容深链
  const contentLink = appeal.patch ? `/${appeal.patch.uniqueId}` : null

  return (
    <Card>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Chip color="primary" variant="flat" size="sm">
            {MODERATION_CONTENT_TYPE_MAP[appeal.contentType] ??
              appeal.contentType}
          </Chip>
          <Chip
            color={statusColorMap[appeal.status] ?? 'warning'}
            variant="flat"
            size="sm"
          >
            {APPEAL_STATUS_MAP[appeal.status] ?? appeal.status}
          </Chip>
          {!appeal.original && (
            <Chip color="default" variant="flat" size="sm">
              内容已被删除
            </Chip>
          )}
          {isRestored && (
            <Chip color="success" variant="flat" size="sm">
              内容已被恢复
            </Chip>
          )}
          <span className="text-sm text-default-500">
            #{appeal.id} · <KunTimeAgo date={appeal.updated} />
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

        <div className="flex items-center gap-2">
          <Avatar
            src={appeal.user.avatar}
            size="sm"
            showFallback
            name={appeal.user.name.charAt(0).toUpperCase()}
          />
          <span className="text-sm">{appeal.user.name}</span>
          <span className="text-sm text-default-500">
            内容 ID: {appeal.contentId}
          </span>
        </div>

        {appeal.rejectReason && (
          <p className="text-sm text-danger">
            原审核拒绝原因: {appeal.rejectReason}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-sm text-default-500">原内容</p>
            <div className="rounded-lg bg-default-100 p-2 text-sm">
              {appeal.original ? (
                <KunAppealPayload
                  contentType={appeal.contentType}
                  payload={appeal.original}
                />
              ) : (
                '(内容已被删除)'
              )}
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-sm text-default-500">申诉修改后内容</p>
            <div className="rounded-lg bg-default-100 p-2 text-sm">
              <KunAppealPayload
                contentType={appeal.contentType}
                payload={withUnchangedFields(appeal.payload, appeal.original)}
              />
            </div>
          </div>
        </div>

        {appeal.status === 'pending' && (
          <div className="flex justify-end gap-2">
            <KunButton
              size="sm"
              color="success"
              variant="flat"
              isPending={handling}
              isDisabled={!appeal.contentHidden}
              onPress={() => handle(true)}
            >
              通过
            </KunButton>
            <KunButton
              size="sm"
              color="danger"
              variant="flat"
              isPending={handling}
              onPress={onOpen}
            >
              拒绝
            </KunButton>
          </div>
        )}

        <Modal isOpen={isOpen} onClose={onClose} placement="center">
          <ModalContent>
            <ModalHeader>拒绝申诉</ModalHeader>
            <ModalBody>
              {appeal.contentHidden ? (
                <p>
                  拒绝申诉将<b>硬删除</b>该{contentLabel}
                  （评论会连同其回复一并删除），此操作不可恢复，确定继续吗？
                </p>
              ) : appeal.original ? (
                // 列表是读取时的快照, 删不删以处理那一刻的状态为准
                <p>
                  该{contentLabel}
                  已被恢复，拒绝申诉只会关闭这条申诉，不会删除它。若它在此期间又被隐藏，则仍会被
                  <b>硬删除</b>，确定继续吗？
                </p>
              ) : (
                <p>
                  该{contentLabel}
                  已被删除，拒绝申诉只会关闭这条申诉，确定继续吗？
                </p>
              )}
            </ModalBody>
            <ModalFooter>
              <KunButton variant="light" onPress={onClose}>
                取消
              </KunButton>
              <KunButton
                color="danger"
                isPending={handling}
                onPress={() => handle(false)}
              >
                {appeal.contentHidden ? '拒绝并删除' : '拒绝申诉'}
              </KunButton>
            </ModalFooter>
          </ModalContent>
        </Modal>
      </CardBody>
    </Card>
  )
}
