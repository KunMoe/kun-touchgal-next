'use client'

import { useState } from 'react'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { Alert } from '~/components/ui/Alert'
import { Snippet } from '~/components/ui/Snippet'
import { Card, CardBody, CardFooter } from '~/components/ui/Card'
import { kunFetchPost } from '~/utils/kunFetch'
import { Mail } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'

export const KunEmailNoticeCard = () => {
  const searchParams = useSearchParams()
  // 现行的链接带用户 id 与对它的签名; 改用签名之前发出的邮件带的是邮箱与七天内有效的验证码
  const uid = searchParams.get('u')
  const token = searchParams.get('t')
  // 两个参数只要带了一个就按现行链接处理: 被截断的链接交给服务端回「链接无效」,
  // 而不是落到旧分支去显示一个不存在的邮箱
  const signedLink =
    uid !== null || token !== null
      ? { uid: Number(uid ?? ''), token: token ?? '' }
      : null
  const email = searchParams.get('email') || kunMoyuMoe.domain.main
  const code = searchParams.get('code') || kunMoyuMoe.domain.main

  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const handleDisableEmailNotice = async () => {
    setLoading(true)
    const res = await kunFetchPost(
      `/auth/email-notice/disable`,
      signedLink ?? { email, validateEmailCode: code }
    )
    setLoading(false)
    kunErrorHandler(res, () => {
      setSuccess(true)
      toast.success('取消邮件订阅成功!')
    })
  }

  return (
    <Card className="w-full max-w-2xl">
      <CardBody className="gap-4">
        <Alert
          title="提示"
          description={
            signedLink
              ? '取消之后想重新接收邮件通知, 请您登录后在用户设置页面开启'
              : '您可以在收到邮件的七天内取消邮件订阅, 如果取消失败, 请您登录后在用户设置页面取消邮件订阅'
          }
          color="secondary"
          variant="faded"
        />

        {!signedLink && (
          <div className="overflow-auto">
            <Snippet
              disableCopy
              symbol=""
              size="lg"
              className="w-full overflow-auto"
              color="primary"
              copyIcon={<Mail />}
            >
              {email}
            </Snippet>
          </div>
        )}
      </CardBody>

      <CardFooter className="justify-center">
        <KunButton
          size="lg"
          color={success ? 'success' : 'primary'}
          variant="shadow"
          onPress={handleDisableEmailNotice}
          isDisabled={success}
          isPending={loading}
        >
          {success ? '取消订阅成功' : '取消邮件订阅'}
        </KunButton>
      </CardFooter>
    </Card>
  )
}
