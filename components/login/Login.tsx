'use client'

import { useTransition } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { KunButton } from '~/components/ui/Button'
import { Input } from '~/components/ui/Input'
import { Link } from '~/components/ui/Link'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { kunFetchPost } from '~/utils/kunFetch'
import { signInKunSession } from '~/store/session'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { resolveKunLoginRedirect } from '~/utils/loginRedirect'
import { useRouter } from '@bprogress/next/app'
import toast from 'react-hot-toast'
import { KunCaptchaModal } from '~/components/kun/auth/CaptchaModal'
import { KunTextDivider } from '~/components/kun/TextDivider'
import type * as z from 'zod'
import type { loginSchema } from '~/validations/auth'
import type { UserState } from '~/types/api/session'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'

type LoginFormData = z.infer<typeof loginSchema>

export const LoginForm = () => {
  const { isOpen, onOpen, onClose } = useDisclosure()
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  const { control, watch, reset } = useForm<LoginFormData>({
    defaultValues: {
      name: '',
      password: ''
    }
  })

  const handleCaptchaSuccess = async (code: string) => {
    startTransition(async () => {
      onClose()
      const res = await kunFetchPost('/auth/login', {
        ...watch(),
        captcha: code
      })

      kunErrorHandler(res, (value) => {
        if (value.require2FA) {
          router.push(`/login/2fa${window.location.search}`)
        } else {
          const state = value as UserState
          signInKunSession(state)
          reset()
          toast.success('登录成功!')
          router.push(resolveKunLoginRedirect(window.location.search))
        }
      })
    })
  }

  return (
    <KunForm
      className="flex w-full flex-col gap-4"
      isPending={isPending}
      onSubmit={() => onOpen()}
    >
      <Controller
        name="name"
        control={control}
        render={({ field }) => (
          <Input
            {...field}
            isRequired
            label="用户名或邮箱"
            placeholder="请输入用户名或邮箱"
            type="text"
            variant="bordered"
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        )}
      />
      <Controller
        name="password"
        control={control}
        render={({ field }) => (
          <Input
            {...field}
            isRequired
            label="密码"
            placeholder="请输入密码"
            type="password"
            variant="bordered"
            autoComplete="current-password"
          />
        )}
      />
      <KunSubmitButton color="primary" className="mt-1 w-full">
        登录
      </KunSubmitButton>

      <KunCaptchaModal
        isOpen={isOpen}
        onClose={onClose}
        onSuccess={handleCaptchaSuccess}
      />

      <KunTextDivider text="或" dividerClass="my-1" />

      <KunButton
        color="primary"
        variant="bordered"
        className="w-full"
        onPress={() => router.push('/register')}
      >
        注册
      </KunButton>

      <div className="flex items-center justify-center gap-1.5 pt-1 text-sm text-default-500">
        <span>忘记密码?</span>
        <Link href="/auth/forgot" className="text-sm">
          重置密码
        </Link>
      </div>
    </KunForm>
  )
}
