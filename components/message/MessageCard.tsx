import { KunCardLink, CardBody } from '~/components/ui/Card'
import { Avatar } from '~/components/ui/Avatar'
import { Chip } from '~/components/ui/Chip'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import {
  AtSign,
  Bell,
  GitPullRequestArrow,
  Heart,
  Mail,
  MessageCircle,
  MonitorCog,
  ThumbsUp,
  Users
} from 'lucide-react'
import { MESSAGE_STATUS, MESSAGE_TYPE_MAP } from '~/constants/message'
import { KunAvatar } from '~/components/kun/floating-card/KunAvatar'
import type { Message } from '~/types/api/message'

interface Props {
  msg: Message
}

const getNotificationIcon = (type: string) => {
  switch (type) {
    case 'system':
      return <MonitorCog className="size-5 text-secondary-500" />
    case 'pm':
      return <Mail className="size-5 text-secondary-500" />
    case 'like':
      return <ThumbsUp className="size-5 text-secondary-500" />
    case 'favorite':
      return <Heart className="size-5 text-danger-500" />
    case 'comment':
      return <MessageCircle className="size-5 text-primary-500" />
    case 'pr':
      return <GitPullRequestArrow className="size-5 text-success-500" />
    case 'follow':
      return <Users className="size-5 text-success-500" />
    case 'mention':
      return <AtSign className="size-5 text-success-500" />
    default:
      return <Bell className="size-5 text-default-500" />
  }
}

const getCardRoute = (msg: Message) => {
  // link 优先, 否则系统消息 (无 sender) 无法跳转到指定页面
  if (msg.link) {
    return msg.link
  }
  if (!msg.sender) {
    return '/'
  }
  return `/user/${msg.sender.id}/comment`
}

export const MessageCard = ({ msg }: Props) => {
  const href = getCardRoute(msg)

  return (
    <KunCardLink
      href={href}
      prefetch={false}
      className="w-full border border-default-100 dark:border-default-200"
    >
      <CardBody className="flex flex-row items-center gap-4">
        {msg.sender ? (
          <KunAvatar
            isInsideLink
            uid={msg.sender.id}
            avatarProps={{
              src: msg.sender.avatar,
              name: msg.sender.name
            }}
          />
        ) : (
          <Avatar src="/logo.webp" name="系统消息" />
        )}

        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            {getNotificationIcon(msg.type)}

            <span className="font-semibold">
              {msg.sender ? msg.sender.name : '系统'}
            </span>

            <span>{MESSAGE_TYPE_MAP[msg.type]}</span>
          </div>
          <p className="text-default-600">{msg.content}</p>
          <span className="text-sm text-default-400">
            <KunTimeAgo date={msg.created} />
          </span>
        </div>
        {msg.status === MESSAGE_STATUS.unread ? (
          <Chip color="danger" size="sm">
            新消息
          </Chip>
        ) : (
          <Chip color="default" size="sm">
            已阅读
          </Chip>
        )}
      </CardBody>
    </KunCardLink>
  )
}
