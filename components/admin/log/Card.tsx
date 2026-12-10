import { KunAvatar } from '~/components/kun/floating-card/KunAvatar'
import { Avatar } from '~/components/ui/Avatar'
import { Card, CardBody } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'
import { formatDate } from '~/utils/time'
import { ADMIN_LOG_TYPE_MAP } from '~/constants/admin'
import { DELETED_USER_NAME } from '~/constants/user'
import type { AdminLogType } from '~/constants/admin'
import type { AdminLog } from '~/types/api/admin'

interface Props {
  log: AdminLog
}

export const LogCard = ({ log }: Props) => {
  return (
    <Card>
      <CardBody>
        <div className="flex gap-4">
          {log.user ? (
            <KunAvatar
              uid={log.user.id}
              avatarProps={{
                name: log.user.name,
                src: log.user.avatar
              }}
            />
          ) : (
            <Avatar
              className="shrink-0"
              name={log.actorName ?? undefined}
              alt={log.actorName ?? DELETED_USER_NAME}
            />
          )}
          <div className="w-full min-w-0">
            <pre className="whitespace-pre-wrap break-all">{log.content}</pre>

            <div className="flex items-center gap-4 mt-2">
              <span className="text-sm text-default-500">
                {formatDate(log.created, {
                  isPrecise: true,
                  isShowYear: true
                })}
              </span>

              <Chip color="primary" variant="flat" size="sm">
                {ADMIN_LOG_TYPE_MAP[log.type as AdminLogType]}
              </Chip>

              {/* 账号已删除: 头像点不进主页, 用写入时记下的名字说明是谁 */}
              {!log.user && (
                <span className="text-sm text-default-500">
                  {log.actorName
                    ? `${log.actorName} (${DELETED_USER_NAME})`
                    : DELETED_USER_NAME}
                </span>
              )}
            </div>
          </div>
        </div>
      </CardBody>
    </Card>
  )
}
