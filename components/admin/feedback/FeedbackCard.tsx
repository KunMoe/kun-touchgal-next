import { KunLinkButton } from '~/components/ui/LinkButton'
import { Card, CardBody } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'
import { KunAvatar } from '~/components/kun/floating-card/KunAvatar'
import { formatDate } from '~/utils/time'
import { FeedbackHandler } from './FeedbackHandler'
import type { AdminFeedback } from '~/types/api/admin'

interface Props {
  feedback: AdminFeedback
  onHandled: (feedbackId: number, reply: string) => void
}

export const FeedbackCard = ({ feedback, onHandled }: Props) => {
  const handled = feedback.status === 'handled'
  return (
    <Card>
      <CardBody>
        <div className="flex items-start justify-between">
          <div className="flex gap-4">
            <KunAvatar
              uid={feedback.user.id}
              avatarProps={{
                name: feedback.user.name,
                src: feedback.user.avatar
              }}
            />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-semibold">{feedback.user.name}</h2>
                <span className="text-sm text-default-500">
                  {formatDate(feedback.created, {
                    isPrecise: true,
                    isShowYear: true
                  })}
                </span>
              </div>
              <p className="mt-1 text-sm text-default-500">
                {feedback.game
                  ? `对「${feedback.game.name}」的反馈`
                  : '游戏已删除或无法关联'}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{feedback.content}</p>
              {handled && feedback.reply && (
                <p className="mt-1 whitespace-pre-wrap text-default-500">
                  处理回复：{feedback.reply}
                </p>
              )}

              <div className="flex items-center gap-4 mt-2">
                <Chip color={handled ? 'success' : 'danger'} variant="flat">
                  {handled ? '已处理' : '未处理'}
                </Chip>
                {feedback.game && (
                  <KunLinkButton
                    size="sm"
                    color="primary"
                    variant="flat"
                    href={`/${feedback.game.uniqueId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    前往游戏
                  </KunLinkButton>
                )}
                <KunLinkButton
                  size="sm"
                  color="primary"
                  variant="flat"
                  href={`/user/${feedback.user.id}/comment`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  前往用户
                </KunLinkButton>
              </div>
            </div>
          </div>

          <FeedbackHandler initialFeedback={feedback} onHandled={onHandled} />
        </div>
      </CardBody>
    </Card>
  )
}
