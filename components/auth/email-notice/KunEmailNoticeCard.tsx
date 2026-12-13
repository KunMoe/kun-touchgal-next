'use client'

import { useState } from 'react'
import { Alert } from '~/components/ui/Alert'
import { Card, CardBody, CardFooter } from '~/components/ui/Card'
import { kunFetchPost } from '~/utils/kunFetch'
import { useSearchParams } from 'next/navigation'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'

export const KunEmailNoticeCard = () => {
  const searchParams = useSearchParams()
  // 链接带用户 id 与对它的签名; 缺了、被截断的 (含改用签名之前的旧链接) 交给服务端回「链接无效」
  const uid = Number(searchParams.get('u') ?? '')
  const token = searchParams.get('t') ?? ''

  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const handleDisableEmailNotice = async () => {
    setLoading(true)
    const res = await kunFetchPost(`/auth/email-notice/disable`, { uid, token })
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
          description="取消之后想重新接收邮件通知, 请您登录后在用户设置页面开启"
          color="secondary"
          variant="faded"
        />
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
