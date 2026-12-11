'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from '@bprogress/next/app'
import { KunButton } from '~/components/ui/Button'
import { Input } from '~/components/ui/Input'
import toast from 'react-hot-toast'
import { signInKunSession } from '~/store/session'
import {
  isKunTransportFailure,
  kunFetchGet,
  kunFetchPost
} from '~/utils/kunFetch'
import { resolveKunLoginRedirect } from '~/utils/loginRedirect'
import { KunTextDivider } from '~/components/kun/TextDivider'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'

export const TwoFactor = () => {
  const [token, setToken] = useState('')
  const [isUsingBackupCode, setIsUsingBackupCode] = useState(false)
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    const checkTempToken = async () => {
      const res = await kunFetchGet('/auth/check-temp-token')
      // 处理器说临时令牌无效才退回登录页; 请求没得到 2xx 应答 (断网、网关错误) 时留在原地,
      // 提交验证码时自会报错
      if (typeof res === 'string' && !isKunTransportFailure(res)) {
        router.push(`/login${window.location.search}`)
      }
    }

    checkTempToken()
  }, [router])

  const handleSubmit = () => {
    if (!token) {
      toast.error('请输入验证码')
      return
    }

    startTransition(async () => {
      const response = await kunFetchPost('/auth/verify-2fa', {
        token,
        isBackupCode: isUsingBackupCode
      })

      if (typeof response === 'string') {
        toast.error(response)
      } else {
        signInKunSession(response)
        toast.success('验证成功，欢迎回来！')
        router.push(resolveKunLoginRedirect(window.location.search))
      }
    })
  }

  return (
    <KunForm
      className="flex w-full flex-col gap-4"
      isPending={isPending}
      onSubmit={handleSubmit}
    >
      <p className="text-center text-sm text-default-500">
        {isUsingBackupCode
          ? '请输入您的备用验证码'
          : '请输入身份验证器应用中显示的验证码'}
      </p>

      <Input
        isRequired
        label={isUsingBackupCode ? '备用验证码' : '6 位验证码'}
        placeholder={
          isUsingBackupCode ? '请输入备用验证码' : '请输入 6 位验证码'
        }
        value={token}
        onValueChange={setToken}
        variant="bordered"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={isUsingBackupCode ? 10 : 6}
      />

      <KunSubmitButton color="primary" className="mt-1 w-full">
        {isPending ? '验证中...' : '验证'}
      </KunSubmitButton>

      <KunTextDivider dividerClass="my-1" text="或" />

      <KunButton
        type="button"
        color="primary"
        variant="bordered"
        className="w-full"
        onPress={() => setIsUsingBackupCode(!isUsingBackupCode)}
      >
        {isUsingBackupCode ? '使用身份验证器应用' : '使用备用验证码'}
      </KunButton>
    </KunForm>
  )
}
