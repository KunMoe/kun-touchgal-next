'use client'

import { kunMoyuMoe } from '~/config/moyu-moe'
import { useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import type { z } from 'zod'
import { Checkbox } from '~/components/ui/Checkbox'
import {
  Dropdown,
  DropdownTrigger,
  DropdownMenu,
  DropdownItem
} from '~/components/ui/Dropdown'
import { KunButton } from '~/components/ui/Button'
import { Input } from '~/components/ui/Input'
import { Link } from '~/components/ui/Link'
import { ChevronDown } from 'lucide-react'
import { kunFetchPost } from '~/utils/kunFetch'
import type { registerSchema } from '~/validations/auth'
import { signInKunSession } from '~/store/session'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import toast from 'react-hot-toast'
import { EmailVerification } from '~/components/kun/verification-code/Code'
import { useRouter } from '@bprogress/next/app'
import { KunTextDivider } from '~/components/kun/TextDivider'
import { KUN_EMAIL_DOMAIN_WHITELIST } from '~/constants/email/whitelist'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'

type RegisterFormData = z.infer<typeof registerSchema>

export const RegisterForm = () => {
  const router = useRouter()
  const [isAgree, setIsAgree] = useState(false)

  const [emailLocal, setEmailLocal] = useState('')
  const [emailDomain, setEmailDomain] = useState(KUN_EMAIL_DOMAIN_WHITELIST[0])

  const { control, watch, reset } = useForm<RegisterFormData>({
    defaultValues: {
      name: '',
      code: '',
      password: ''
    }
  })

  const fullEmail = useMemo(() => {
    const trimmed = emailLocal.trim()
    return trimmed ? `${trimmed}@${emailDomain}` : ''
  }, [emailLocal, emailDomain])

  const handleRegister = async () => {
    if (!isAgree) {
      toast.error('请您勾选同意我们的用户协议')
      return
    }

    const { name, code, password } = watch()
    const res = await kunFetchPost('/auth/register', {
      name,
      email: fullEmail,
      code,
      password
    })

    kunErrorHandler(res, (value) => {
      signInKunSession(value)
      reset()
      setEmailLocal('')
      setEmailDomain(KUN_EMAIL_DOMAIN_WHITELIST[0])
      toast.success('注册成功!')
      router.push(`/user/${value.uid}/comment`, { scroll: false })
    })
  }

  return (
    <KunForm className="flex w-full flex-col gap-4" onSubmit={handleRegister}>
      <Controller
        name="name"
        control={control}
        render={({ field }) => (
          <Input
            {...field}
            isRequired
            label="用户名"
            placeholder="请输入用户名"
            type="text"
            variant="bordered"
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        )}
      />
      <div className="flex items-end gap-2">
        <Input
          isRequired
          label="邮箱"
          placeholder="邮箱前缀"
          type="text"
          variant="bordered"
          autoComplete="email"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={emailLocal}
          onValueChange={setEmailLocal}
          className="min-w-0 flex-1"
        />
        <Dropdown>
          <DropdownTrigger>
            <KunButton
              variant="bordered"
              className="h-10 w-36 shrink-0 justify-between border-default-200 px-3 text-sm font-normal text-foreground sm:w-40"
              endContent={<ChevronDown className="size-4 text-default-500" />}
            >
              @{emailDomain}
            </KunButton>
          </DropdownTrigger>
          <DropdownMenu
            aria-label="邮箱域名"
            selectionMode="single"
            selectedKeys={new Set([emailDomain])}
            disallowEmptySelection
            onSelectionChange={(keys) => {
              const [key] = Array.from(keys)
              if (typeof key === 'string') {
                setEmailDomain(key)
              }
            }}
            className="max-h-72 overflow-y-auto"
          >
            {KUN_EMAIL_DOMAIN_WHITELIST.map((domain) => (
              <DropdownItem key={domain}>@{domain}</DropdownItem>
            ))}
          </DropdownMenu>
        </Dropdown>
      </div>
      <Controller
        name="code"
        control={control}
        render={({ field }) => (
          <Input
            {...field}
            isRequired
            label="验证码"
            placeholder="6 位邮箱验证码"
            type="text"
            inputMode="numeric"
            variant="bordered"
            autoComplete="one-time-code"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            endContent={
              <EmailVerification
                username={watch().name}
                email={fullEmail}
                type="register"
              />
            }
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
            autoComplete="new-password"
          />
        )}
      />

      <div className="flex flex-wrap items-center gap-y-1 text-sm">
        <Checkbox isSelected={isAgree} onValueChange={setIsAgree}>
          <span className="text-sm">我同意</span>
        </Checkbox>
        <Link className="ml-1 text-sm" href="/doc/notice/privacy">
          {kunMoyuMoe.titleShort} 用户协议
        </Link>
      </div>

      <KunSubmitButton color="primary" className="mt-1 w-full">
        注册
      </KunSubmitButton>

      <KunTextDivider text="或" dividerClass="my-1" />

      <KunButton
        color="primary"
        variant="bordered"
        className="w-full"
        onPress={() => router.push('/login')}
      >
        登录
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
