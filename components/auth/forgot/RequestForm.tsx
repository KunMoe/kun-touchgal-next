'use client'

import { useState } from 'react'
import { Controller } from 'react-hook-form'
import { Input } from '~/components/ui/Input'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Mail } from 'lucide-react'
import { kunFetchPost } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { forgotPasswordRequestSchema } from '~/validations/forgot'
import { KunCaptchaModal } from '~/components/kun/auth/CaptchaModal'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'
import { useKunZodForm } from '~/components/kun/form/useKunZodForm'

// 表单只管邮箱: captcha 要到验证码弹窗之后才有, 拿整份请求体 schema 校验, 填对了也过不去
const requestFormSchema = forgotPasswordRequestSchema.pick({ email: true })

interface Props {
  setSent: (sent: boolean) => void
}

export const RequestForm = ({ setSent }: Props) => {
  const [loading, setLoading] = useState(false)
  const { isOpen, onOpen, onClose } = useDisclosure()

  const { form, submit, errorOf } = useKunZodForm(requestFormSchema, {
    inline: ['email'],
    defaultValues: {
      email: ''
    }
  })

  const handleCaptchaSuccess = async (code: string) => {
    onClose()
    setLoading(true)

    const res = await kunFetchPost('/forgot/request', {
      email: form.getValues().email,
      captcha: code
    })
    kunErrorHandler(res, () => {
      setSent(true)
    })

    setLoading(false)
  }

  return (
    <KunForm
      className="w-full space-y-4"
      isPending={loading}
      onSubmit={submit(() => onOpen())}
    >
      <Controller
        name="email"
        control={form.control}
        render={({ field }) => (
          <Input
            {...field}
            label="邮箱"
            placeholder="请输入您的邮箱"
            autoComplete="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            {...errorOf('email')}
            startContent={<Mail className="size-4 shrink-0 text-default-400" />}
          />
        )}
      />
      <KunSubmitButton color="primary" className="w-full">
        发送重置链接
      </KunSubmitButton>

      <KunCaptchaModal
        isOpen={isOpen}
        onClose={onClose}
        onSuccess={handleCaptchaSuccess}
      />
    </KunForm>
  )
}
