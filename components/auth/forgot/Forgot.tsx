'use client'

import { useEffect, useRef, useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import { Divider } from '~/components/ui/Divider'
import { LockKeyhole, MailCheck } from 'lucide-react'
import { useRouter } from '@bprogress/next/app'
import { RequestForm } from './RequestForm'
import { kunAnnounce } from '~/components/kun/toast/announcement'

export const ForgotPassword = () => {
  const router = useRouter()
  const [sent, setSent] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)

  // 请求成功后持有焦点的表单 (连同验证码弹窗) 整块换成结果面板: 焦点移到标题, 结果经 live region
  // 播报。要等这次提交之后再移: 弹窗还挂着的时候它的 FocusScope 会把移出去的焦点拉回弹窗
  useEffect(() => {
    if (!sent) {
      return
    }
    headingRef.current?.focus()
    kunAnnounce(
      '重置密码请求已提交。如果该邮箱已注册，则将很快收到一封包含重置密码链接的邮件。'
    )
  }, [sent])

  return (
    <div className="mx-auto flex w-full items-center justify-center px-4 py-8 sm:py-12">
      <Card className="w-full max-w-[420px] rounded-[22px] border border-default-200/60 bg-background shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
        <CardHeader className="flex flex-col gap-2 px-6 pb-5 pt-7 sm:px-8">
          <div className="mx-auto rounded-full bg-primary/10 p-3">
            {sent ? (
              <MailCheck className="size-6 text-primary" />
            ) : (
              <LockKeyhole className="size-6 text-primary" />
            )}
          </div>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="text-center text-2xl font-bold tracking-tight outline-none"
          >
            重置密码
          </h1>
          <p className="text-center text-sm text-default-500">
            {sent ? '重置密码请求已提交' : '输入您的邮箱以发送重置密码链接'}
          </p>
        </CardHeader>
        <Divider />
        <CardBody className="space-y-4 px-6 py-6 sm:px-8">
          {sent ? (
            <>
              <p className="text-center text-sm leading-6 text-default-500">
                如果该邮箱已注册，则将很快收到一封包含重置密码链接的邮件。
                <br />
                如果没有收到请检查垃圾邮件。
              </p>
              <KunButton
                color="primary"
                className="w-full"
                onPress={() => router.push('/login')}
              >
                返回登录
              </KunButton>
            </>
          ) : (
            <RequestForm setSent={setSent} />
          )}
        </CardBody>
      </Card>
    </div>
  )
}
