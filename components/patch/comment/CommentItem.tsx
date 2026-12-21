'use client'

import { memo, type SetStateAction } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Card, CardBody } from '~/components/ui/Card'
import { Divider } from '~/components/ui/Divider'
import { Chip } from '~/components/ui/Chip'
import { Tooltip } from '~/components/ui/Tooltip'
import { KunUser } from '~/components/kun/floating-card/KunUser'
import { MessageCircle } from 'lucide-react'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { PublishComment } from './PublishComment'
import { CommentLikeButton } from './CommentLike'
import { CommentDropdown } from './CommentDropdown'
import { CommentContent } from './CommentContent'
import { CommentReplyPager } from './CommentReplyPager'
import { getVisibleReplies, type ReplyViewState } from './replyPagination'
import type { PatchComment } from '~/types/api/patch'
import { isPendingStatus } from '~/constants/contentStatus'

export interface CommentReplyTarget {
  commentId: number
  username: string
}

interface Props {
  patchId: number
  resourceId?: number
  comment: PatchComment
  // 这两个只在落在本楼 (根评论或它的回复) 时有值, 落在别的楼时是 null
  highlightedCommentId: number | null
  replyTo: CommentReplyTarget | null
  replyView: ReplyViewState | undefined
  setComments: (comments: SetStateAction<PatchComment[]>) => void
  setReplyTo: (target: CommentReplyTarget | null) => void
  onReplyViewChange: (rootId: number, view: ReplyViewState) => void
  onCreated: (comment: PatchComment) => void
  onDeleted: (comment: PatchComment) => void
}

// 一楼: 一条根评论连同它的回复。每条评论带一个下拉、三个弹窗与两三个气泡, 整页一起重渲染很贵,
// 所以按楼 memo: 属性只收与本楼有关的状态, 回调要跨渲染不变 (见 Comments.tsx)
export const CommentItem = memo(function CommentItem({
  patchId,
  resourceId,
  comment,
  highlightedCommentId,
  replyTo,
  replyView,
  setComments,
  setReplyTo,
  onReplyViewChange,
  onCreated,
  onDeleted
}: Props) {
  const toggleReply = (target: PatchComment) =>
    setReplyTo(
      replyTo?.commentId === target.id
        ? null
        : { commentId: target.id, username: target.user.name }
    )

  return (
    <Card
      id={`comment-${comment.id}`}
      className={
        highlightedCommentId === comment.id
          ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
          : undefined
      }
    >
      <CardBody className="space-y-3">
        <div className="space-y-2">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <KunUser
                user={comment.user}
                userProps={{
                  name: comment.user.name,
                  description: <KunTimeAgo date={comment.created} />,
                  avatarProps: {
                    showFallback: true,
                    name: comment.user.name,
                    src: comment.user.avatar
                  }
                }}
              />
              {isPendingStatus('comment', comment.status) && (
                <Tooltip content="审核中，仅你和管理员可见">
                  <Chip color="warning" variant="flat" size="sm">
                    待审核
                  </Chip>
                </Tooltip>
              )}
            </div>
            <CommentDropdown
              comment={comment}
              setComments={setComments}
              onDeleted={onDeleted}
            />
          </div>

          <CommentContent comment={comment} />

          <div className="flex gap-2">
            <CommentLikeButton
              comment={comment}
              setComments={setComments}
              isDisabled={isPendingStatus('comment', comment.status)}
            />
            <KunButton
              variant="ghost"
              size="sm"
              className="gap-2"
              isDisabled={isPendingStatus('comment', comment.status)}
              onPress={() => toggleReply(comment)}
            >
              <MessageCircle className="size-4" />
              回复
            </KunButton>
          </div>
        </div>

        {comment.reply.length > 0 && (
          <>
            <Divider />
            <div
              id={`comment-replies-${comment.id}`}
              className="space-y-4 pl-4 scroll-mt-20"
            >
              {getVisibleReplies(
                comment.reply,
                replyView,
                replyTo?.commentId
              ).map((reply) => (
                <div
                  key={reply.id}
                  id={`comment-${reply.id}`}
                  className={
                    highlightedCommentId === reply.id
                      ? 'space-y-2 scroll-mt-20 rounded-large ring-2 ring-primary ring-offset-2 ring-offset-background'
                      : 'space-y-2 scroll-mt-20'
                  }
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <KunUser
                        user={reply.user}
                        userProps={{
                          name: reply.user.name,
                          description: reply.replyToUser ? (
                            <>
                              回复了 @{reply.replyToUser.name} ·{' '}
                              <KunTimeAgo date={reply.created} />
                            </>
                          ) : (
                            <KunTimeAgo date={reply.created} />
                          ),
                          avatarProps: {
                            showFallback: true,
                            name: reply.user.name,
                            src: reply.user.avatar,
                            size: 'sm'
                          }
                        }}
                      />
                      {isPendingStatus('comment', reply.status) && (
                        <Tooltip content="审核中，仅你和管理员可见">
                          <Chip color="warning" variant="flat" size="sm">
                            待审核
                          </Chip>
                        </Tooltip>
                      )}
                    </div>
                    <CommentDropdown
                      comment={reply}
                      setComments={setComments}
                      onDeleted={onDeleted}
                    />
                  </div>

                  <CommentContent comment={reply} />

                  <div className="flex gap-2">
                    <CommentLikeButton
                      comment={reply}
                      setComments={setComments}
                      isDisabled={isPendingStatus('comment', reply.status)}
                    />
                    <KunButton
                      variant="ghost"
                      size="sm"
                      className="gap-2"
                      isDisabled={isPendingStatus('comment', reply.status)}
                      onPress={() => toggleReply(reply)}
                    >
                      <MessageCircle className="size-4" />
                      回复
                    </KunButton>
                  </div>

                  {replyTo?.commentId === reply.id && (
                    <div className="mt-2">
                      <PublishComment
                        patchId={patchId}
                        resourceId={resourceId}
                        parentId={reply.id}
                        receiverUsername={replyTo.username}
                        onSuccess={() => setReplyTo(null)}
                        setNewComment={onCreated}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
            <CommentReplyPager
              listId={`comment-replies-${comment.id}`}
              label={`${comment.user.name} 的评论的回复分页`}
              replyCount={comment.reply.length}
              view={replyView}
              onChange={(view) => onReplyViewChange(comment.id, view)}
            />
          </>
        )}

        {replyTo?.commentId === comment.id && (
          <div className="mt-2 pl-4">
            <PublishComment
              patchId={patchId}
              resourceId={resourceId}
              parentId={comment.id}
              receiverUsername={replyTo.username}
              onSuccess={() => setReplyTo(null)}
              setNewComment={onCreated}
            />
          </div>
        )}
      </CardBody>
    </Card>
  )
})
