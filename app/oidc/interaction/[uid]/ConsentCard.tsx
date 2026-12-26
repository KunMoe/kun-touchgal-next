'use client'

import { KunButton } from '~/components/ui/Button'
import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'

const SCOPE_LABEL: Record<string, string> = {
  openid: '确认你的身份（唯一标识）',
  profile: '你的用户名、头像与主页地址',
  email: '你的邮箱地址',
  offline_access: '在你离线时保持登录'
}

interface Props {
  clientName: string
  scopes: string[]
  interactionPath: string
  // 上一次点「同意授权」时站点会话服务不可用, 授权没有提交
  sessionUnavailable?: boolean
}

export const ConsentCard = ({
  clientName,
  scopes,
  interactionPath,
  sessionUnavailable = false
}: Props) => {
  return (
    <div className="mx-auto mt-20 max-w-md px-4">
      <Card>
        <CardHeader className="flex-col items-start gap-1">
          <h1 className="text-xl font-semibold">授权请求</h1>
          <p className="text-sm text-default-500">
            <span className="font-medium text-foreground">{clientName}</span>{' '}
            请求访问你的 TouchGal 账号
          </p>
        </CardHeader>
        <CardBody className="gap-4">
          {sessionUnavailable && (
            <p className="text-sm text-warning-600 dark:text-warning-500">
              站点会话服务暂时不可用，刚才的授权没有提交。请稍后再点一次「同意授权」。
            </p>
          )}
          <div className="flex flex-col gap-2">
            <p className="text-sm text-default-500">该应用将获得：</p>
            <div className="flex flex-wrap gap-2">
              {scopes.map((item) => (
                <Chip key={item} variant="flat" color="primary">
                  {SCOPE_LABEL[item] ?? item}
                </Chip>
              ))}
            </div>
          </div>
          <div className="flex gap-3">
            <form
              method="post"
              action={`${interactionPath}/confirm`}
              className="flex-1"
            >
              <KunButton type="submit" color="primary" fullWidth>
                同意授权
              </KunButton>
            </form>
            <form
              method="post"
              action={`${interactionPath}/confirm?error=access_denied`}
              className="flex-1"
            >
              <KunButton type="submit" variant="bordered" fullWidth>
                取消
              </KunButton>
            </form>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}
