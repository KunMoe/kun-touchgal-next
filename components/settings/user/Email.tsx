'use client'

import { useState } from 'react'
import type * as z from 'zod'
import { Controller } from 'react-hook-form'
import { KunButton } from '~/components/ui/Button'
import { Card, CardBody, CardFooter, CardHeader } from '~/components/ui/Card'
import { Input } from '~/components/ui/Input'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { KeyRound, Mail, ShieldCheck } from 'lucide-react'
import { EmailVerification } from '~/components/kun/verification-code/Code'
import { resetEmailSchema } from '~/validations/user'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import toast from 'react-hot-toast'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'
import { useKunZodForm } from '~/components/kun/form/useKunZodForm'

type EmailFormData = z.infer<typeof resetEmailSchema>

interface Props {
  // 改邮箱成功, 服务端已登出其它设备: 宿主据此重读「登录会话」
  onOthersSignedOut: () => void
}

export const Email = ({ onOthersSignedOut }: Props) => {
  const [loading, setLoading] = useState(false)
  // 启用了两步验证的账号, 除当前密码外还要第二因子 (验证码或一个备用验证码)
  const [needsSecondFactor, setNeedsSecondFactor] = useState(false)
  const [isUsingBackupCode, setIsUsingBackupCode] = useState(false)
  const { isOpen, onOpen, onClose } = useDisclosure()

  const { form, submit, errorOf } = useKunZodForm(resetEmailSchema, {
    inline: ['email', 'code', 'currentPassword', 'totp', 'backupCode'],
    defaultValues: {
      email: '',
      code: '',
      currentPassword: '',
      totp: '',
      backupCode: ''
    }
  })
  const { control, watch, setValue, reset } = form

  const clearSecondFactor = () => {
    setValue('totp', '')
    setValue('backupCode', '')
  }

  const closeAuthModal = () => {
    setValue('currentPassword', '')
    clearSecondFactor()
    setIsUsingBackupCode(false)
    onClose()
  }

  const openAuthModal = async () => {
    try {
      const response = await kunFetchGet('/user/setting/2fa/status')

      kunErrorHandler(response, (value) => {
        setNeedsSecondFactor(value.enabled)
        onOpen()
      })
    } catch {
      toast.error('读取 2FA 状态失败, 请稍后重试')
    }
  }

  const handleUpdateEmail = async (data: EmailFormData) => {
    setLoading(true)

    try {
      const res = await kunFetchPost('/user/setting/email', data)
      kunErrorHandler(res, () => {
        reset()
        setIsUsingBackupCode(false)
        onClose()
        toast.success('更新邮箱成功!')
        onOthersSignedOut()
      })
    } catch {
      toast.error('更新邮箱失败, 请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <Card className="w-full overflow-hidden rounded-[22px] border border-default-200/60 bg-background text-sm shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
        <KunForm className="contents" onSubmit={submit(openAuthModal)}>
          <CardHeader className="flex-col items-start gap-1 px-5 pb-0 pt-5">
            <h2 className="text-xl font-semibold text-foreground">邮箱</h2>
            <p className="max-w-2xl leading-6 text-default-500">
              邮箱用于密码恢复和重要安全通知，请确保可以正常接收邮件。
            </p>
          </CardHeader>
          <CardBody className="space-y-4 overflow-visible px-5 py-4">
            <div className="rounded-2xl border border-default-200 bg-default-50/70 p-4 dark:bg-default-100/10">
              <p className="font-medium text-foreground">验证流程</p>
              <p className="mt-1 leading-6 text-default-500">
                先向新邮箱发送验证码，保存时再输入当前密码确认本人操作；已启用两步验证的账户还需要
                2FA 验证码。
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Controller
                name="email"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    type="email"
                    label="新邮箱"
                    placeholder="请输入您的新邮箱"
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    startContent={
                      <Mail className="size-4 pointer-events-none shrink-0 text-default-400" />
                    }
                    {...errorOf('email')}
                  />
                )}
              />
              <Controller
                name="code"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    type="text"
                    inputMode="numeric"
                    label="新邮箱验证码"
                    placeholder="输入 6 位验证码"
                    autoComplete="one-time-code"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    startContent={
                      <KeyRound className="size-4 pointer-events-none shrink-0 text-default-400" />
                    }
                    endContent={
                      <EmailVerification
                        username=""
                        email={watch().email}
                        type="email"
                      />
                    }
                    {...errorOf('code')}
                  />
                )}
              />
            </div>
          </CardBody>
          <CardFooter className="flex flex-col items-start gap-3 border-t border-default-100 bg-default-50/60 px-5 py-4 sm:flex-row sm:items-center dark:bg-default-100/10">
            <p className="min-w-0 flex-1 leading-6 text-default-500">
              如果新邮箱未收到验证码，请检查垃圾邮件或全部邮件。
            </p>
            <KunSubmitButton
              color="primary"
              variant="solid"
              className="w-full sm:ml-auto sm:w-auto"
              isDisabled={loading}
            >
              保存
            </KunSubmitButton>
          </CardFooter>
        </KunForm>
      </Card>

      <Modal
        isOpen={isOpen}
        onClose={closeAuthModal}
        placement="center"
        scrollBehavior="inside"
      >
        <ModalContent>
          <KunForm className="contents" onSubmit={submit(handleUpdateEmail)}>
            <ModalHeader>确认修改邮箱</ModalHeader>
            <ModalBody className="gap-4">
              <p className="text-sm text-default-500">
                {needsSecondFactor
                  ? '请输入当前密码和 2FA 验证码以确认是您本人操作。'
                  : '请输入当前密码以确认是您本人操作。'}
              </p>
              <Controller
                name="currentPassword"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    isRequired
                    type="password"
                    label="当前密码"
                    placeholder="请输入当前密码"
                    autoComplete="current-password"
                    startContent={
                      <KeyRound className="size-4 pointer-events-none shrink-0 text-default-400" />
                    }
                    {...errorOf('currentPassword')}
                  />
                )}
              />
              {needsSecondFactor &&
                (isUsingBackupCode ? (
                  <Controller
                    name="backupCode"
                    control={control}
                    render={({ field }) => (
                      <Input
                        {...field}
                        isRequired
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        label="备用验证码"
                        placeholder="请输入备用验证码"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck="false"
                        startContent={
                          <ShieldCheck className="size-4 pointer-events-none shrink-0 text-default-400" />
                        }
                        {...errorOf('backupCode')}
                      />
                    )}
                  />
                ) : (
                  <Controller
                    name="totp"
                    control={control}
                    render={({ field }) => (
                      <Input
                        {...field}
                        isRequired
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        label="2FA 验证码"
                        placeholder="请输入 6 位验证码"
                        autoComplete="one-time-code"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck="false"
                        startContent={
                          <ShieldCheck className="size-4 pointer-events-none shrink-0 text-default-400" />
                        }
                        {...errorOf('totp')}
                      />
                    )}
                  />
                ))}
              {needsSecondFactor && (
                <KunButton
                  size="sm"
                  variant="light"
                  color="primary"
                  className="self-start"
                  isDisabled={loading}
                  onPress={() => {
                    clearSecondFactor()
                    setIsUsingBackupCode((value) => !value)
                  }}
                >
                  {isUsingBackupCode
                    ? '使用身份验证器验证码'
                    : '使用备用验证码'}
                </KunButton>
              )}
            </ModalBody>
            <ModalFooter>
              <KunButton variant="light" onPress={closeAuthModal}>
                取消
              </KunButton>
              <KunSubmitButton color="primary">确认修改</KunSubmitButton>
            </ModalFooter>
          </KunForm>
        </ModalContent>
      </Modal>
    </>
  )
}
