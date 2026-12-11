'use client'

import type { z } from 'zod'
import { Controller, useForm } from 'react-hook-form'
import { Input } from '~/components/ui/Input'
import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import { Divider } from '~/components/ui/Divider'
import { LockKeyhole } from 'lucide-react'
import type { forgotPasswordResetSchema } from '~/validations/forgot'
import { kunFetchPost } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import toast from 'react-hot-toast'
import { useRouter } from '@bprogress/next/app'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'

type ResetFormData = z.infer<typeof forgotPasswordResetSchema>

interface Props {
  token: string
}

export const ResetForm = ({ token }: Props) => {
  const router = useRouter()

  const { control, watch, reset } = useForm<ResetFormData>({
    defaultValues: {
      token,
      newPassword: '',
      confirmPassword: ''
    }
  })

  const handleResetPassword = async (data: ResetFormData) => {
    if (data.newPassword !== data.confirmPassword) {
      toast.error('您两次输入的密码不一致, 请重新输入')
      return
    }

    const res = await kunFetchPost('/forgot/reset', {
      ...data,
      token
    })
    kunErrorHandler(res, () => {
      reset()
      toast.success('重置密码成功! 正在跳转到登录页')
      router.push('/login')
    })
  }

  return (
    <div className="mx-auto flex w-full items-center justify-center px-4 py-8 sm:py-12">
      <Card className="w-full max-w-[420px] rounded-[22px] border border-default-200/60 bg-background shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
        <CardHeader className="flex flex-col gap-2 px-6 pb-5 pt-7 sm:px-8">
          <div className="mx-auto rounded-full bg-primary/10 p-3">
            <LockKeyhole className="size-6 text-primary" />
          </div>
          <h1 className="text-center text-2xl font-bold tracking-tight">
            设置新密码
          </h1>
          <p className="text-center text-sm text-default-500">
            请输入您的新密码, 设置成功后即可使用新密码登录
          </p>
        </CardHeader>
        <Divider />
        <CardBody className="space-y-4 px-6 py-6 sm:px-8">
          <KunForm
            className="space-y-4"
            onSubmit={() => handleResetPassword(watch())}
          >
            <Controller
              name="newPassword"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  label="新密码"
                  type="password"
                  placeholder="请输入新密码"
                  autoComplete="new-password"
                  startContent={
                    <LockKeyhole className="size-4 shrink-0 text-default-400" />
                  }
                />
              )}
            />
            <Controller
              name="confirmPassword"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  label="确认密码"
                  type="password"
                  placeholder="请再次输入新密码"
                  autoComplete="new-password"
                  startContent={
                    <LockKeyhole className="size-4 shrink-0 text-default-400" />
                  }
                />
              )}
            />
            <KunSubmitButton color="primary" className="w-full">
              确认重置密码
            </KunSubmitButton>
          </KunForm>
        </CardBody>
      </Card>
    </div>
  )
}
