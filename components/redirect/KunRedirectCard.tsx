'use client'

import { useState } from 'react'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { Snippet } from '~/components/ui/Snippet'
import { KunButton } from '~/components/ui/Button'
import { Card, CardBody, CardFooter } from '~/components/ui/Card'
import { ExternalLink, ShieldAlert } from 'lucide-react'
import { CountdownTimer } from './CountdownTimer'
import { useSearchParams } from 'next/navigation'
import { useMounted } from '~/hooks/useMounted'
import { isRedirectableUrl, sanitizeUserHref } from '~/utils/safeUrl'

interface Props {
  // 后台设的跳转延时, 由页面在服务端读出后传进来: 倒计时挂载之前它就已经定了, 不从客户端的 store 取
  // (store 是挂载之后才异步填上的, 倒计时只在挂载那一刻采样一次)
  delaySeconds: number
}

export const KunRedirectCard = ({ delaySeconds }: Props) => {
  const isMounted = useMounted()
  const searchParams = useSearchParams()

  // 延时为 0 即不倒计时: 按钮一开始就可用。能不能跳由这两项现算, 不把「不倒计时」存进 state:
  // 同一个实例换到新的延时 (从有到无) 时, 存下来的初值不会跟着变, 按钮会一直禁用
  const hasCountdown = delaySeconds > 0
  const [isCountdownComplete, setIsCountdownComplete] = useState(false)
  const canProceed = !hasCountdown || isCountdownComplete

  const rawUrl = searchParams.get('url')
  const sanitizedUrl = rawUrl ? sanitizeUserHref(rawUrl) : null
  const isUrlValid = !!sanitizedUrl && isRedirectableUrl(sanitizedUrl)
  const url = isUrlValid ? sanitizedUrl! : kunMoyuMoe.domain.main
  const isInvalid = !!rawUrl && !isUrlValid

  const handleRedirect = () => {
    const safe = sanitizeUserHref(url)
    if (!safe || !isRedirectableUrl(safe)) {
      return
    }
    window.location.href = safe
  }

  return (
    <Card className="w-full max-w-2xl">
      <CardBody className="gap-4">
        <div
          className={`flex items-center gap-2 ${
            isInvalid ? 'text-danger-500' : 'text-warning-500'
          }`}
        >
          <ShieldAlert className="w-5 h-5" />
          <p className="text-lg">
            {isInvalid
              ? '检测到不安全或无效的跳转链接, 已阻止跳转'
              : `您即将离开 ${kunMoyuMoe.titleShort}`}
          </p>
        </div>

        <p className="text-default-500">
          {isInvalid ? '原始链接 (已阻止):' : '您将会被跳转到:'}
        </p>

        <div className="overflow-auto">
          <Snippet
            disableCopy
            symbol=""
            size="lg"
            className="w-full overflow-auto scrollbar-hide"
            color={isInvalid ? 'danger' : 'primary'}
            copyIcon={<ExternalLink />}
          >
            {isInvalid ? rawUrl! : url}
          </Snippet>
        </div>

        {isMounted && !isInvalid && hasCountdown && (
          <CountdownTimer
            delay={delaySeconds}
            onComplete={() => setIsCountdownComplete(true)}
          />
        )}
      </CardBody>

      <CardFooter className="justify-center">
        <KunButton
          size="lg"
          color="primary"
          variant="shadow"
          onPress={handleRedirect}
          isDisabled={!canProceed || isInvalid}
        >
          点击跳转
        </KunButton>
      </CardFooter>
    </Card>
  )
}
