'use client'

import type * as z from 'zod'
import { Controller } from 'react-hook-form'
import { Card, CardBody, CardFooter, CardHeader } from '~/components/ui/Card'
import { Input } from '~/components/ui/Input'
import { Divider } from '~/components/ui/Divider'
import { Link } from '~/components/ui/Link'
import { LockKeyhole } from 'lucide-react'
import toast from 'react-hot-toast'
import { passwordSchema } from '~/validations/user'
import { kunFetchPost } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { useKunSignOut } from '~/hooks/useKunSession'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'
import { useKunZodForm } from '~/components/kun/form/useKunZodForm'
type PasswordFormData = z.infer<typeof passwordSchema>

export const Password = () => {
  const signOut = useKunSignOut()

  const { form, submit, errorOf } = useKunZodForm(passwordSchema, {
    inline: ['oldPassword', 'newPassword'],
    defaultValues: {
      oldPassword: '',
      newPassword: ''
    }
  })
  const { control, reset } = form

  const handleUpdatePassword = async (data: PasswordFormData) => {
    try {
      const res = await kunFetchPost('/user/setting/password', data)
      kunErrorHandler(res, () => {
        reset()
        signOut('password-changed')
      })
    } catch {
      toast.error('更改密码失败, 请稍后重试')
    }
  }

  return (
    <Card className="w-full overflow-hidden rounded-[22px] border border-default-200/60 bg-background text-sm shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
      <KunForm className="contents" onSubmit={submit(handleUpdatePassword)}>
        <CardHeader className="flex-col items-start gap-1 px-5 pb-0 pt-5">
          <h2 className="text-xl font-semibold text-foreground">密码</h2>
          <p className="max-w-2xl leading-6 text-default-500">
            输入当前密码后设置新密码，保存成功后需要重新登录。
          </p>
        </CardHeader>
        <CardBody className="overflow-visible px-5 py-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Controller
              name="oldPassword"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  type="password"
                  label="旧密码"
                  placeholder="请输入当前密码"
                  autoComplete="current-password"
                  startContent={
                    <LockKeyhole className="size-4 pointer-events-none shrink-0 text-default-400" />
                  }
                  {...errorOf('oldPassword')}
                />
              )}
            />
            <Controller
              name="newPassword"
              control={control}
              render={({ field }) => (
                <Input
                  {...field}
                  type="password"
                  label="新密码"
                  placeholder="请输入新密码"
                  autoComplete="new-password"
                  startContent={
                    <LockKeyhole className="size-4 pointer-events-none shrink-0 text-default-400" />
                  }
                  {...errorOf('newPassword')}
                />
              )}
            />
          </div>
        </CardBody>

        <CardFooter className="flex flex-col items-start gap-3 border-t border-default-100 bg-default-50/60 px-5 py-4 sm:flex-row sm:items-center dark:bg-default-100/10">
          <p className="min-w-0 flex-1 leading-6 text-default-500">
            密码长度为 6 到 1000 个字符，至少包含数字和英语字母，可包含
            @!#$%^&*()_-+=\/ 等特殊字符。
          </p>
          <KunSubmitButton
            color="primary"
            variant="solid"
            className="w-full sm:ml-auto sm:w-auto"
          >
            保存
          </KunSubmitButton>
        </CardFooter>

        <Divider />

        <CardFooter className="justify-end px-5 py-3">
          <Link showAnchorIcon href="/auth/forgot" className="text-sm">
            忘记密码?
          </Link>
        </CardFooter>
      </KunForm>
    </Card>
  )
}
