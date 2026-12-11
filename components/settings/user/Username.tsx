'use client'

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
import { useUserStore } from '~/store/userStore'
import { patchKunUser } from '~/store/session'
import { useState } from 'react'
import { kunFetchPost } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { usernameSchema } from '~/validations/user'
import toast from 'react-hot-toast'
import {
  meetsPointGate,
  POINT_GATE_MESSAGE,
  POINT_RULES
} from '~/constants/points'
import { KunButton } from '~/components/ui/Button'

export const Username = () => {
  const user = useUserStore((state) => state.user)
  // draft 为 null 表示尚未编辑, 此时显示 store 里的当前用户名. 不能用 useState(user.name)
  // 做初值: user store 在顶栏 effect 里 post-mount 才水合, 硬刷新时首帧 user.name 为 ''
  const [draft, setDraft] = useState<string | null>(null)
  const username = draft ?? user.name
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { isOpen, onOpen, onOpenChange } = useDisclosure()

  const handleSave = async () => {
    if (!meetsPointGate('rename', user)) {
      toast.error(POINT_GATE_MESSAGE.rename)
      return
    }

    const result = usernameSchema.safeParse({ username })
    if (!result.success) {
      setError(result.error.issues[0].message)
    } else {
      setError('')

      setLoading(true)
      // 发送与写回 store 都用 schema 解析后的值 (已 trim), 原因见 Bio.tsx
      const nextName = result.data.username

      try {
        const res = await kunFetchPost('/user/setting/username', {
          username: nextName
        })
        kunErrorHandler(res, () => {
          toast.success('更新用户名成功')
          patchKunUser({
            name: nextName,
            moemoepointDelta: -POINT_RULES.rename.cost
          })
          setDraft(null)
        })
      } catch {
        toast.error('更新用户名失败, 请稍后重试')
      } finally {
        setLoading(false)
      }
    }
  }

  return (
    <Card className="w-full overflow-hidden rounded-[22px] border border-default-200/60 bg-background text-sm shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
      <CardHeader className="flex-col items-start gap-1 px-5 pb-0 pt-5">
        <h2 className="text-xl font-semibold text-foreground">用户名</h2>
        <p className="max-w-2xl leading-6 text-default-500">
          用户名会显示在主页、评论和消息中，修改前请确认拼写。
        </p>
      </CardHeader>
      <CardBody className="space-y-4 overflow-visible px-5 py-4">
        <Input
          aria-label="用户名"
          placeholder="请输入新的用户名"
          autoComplete="username"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          className="max-w-md"
          value={username}
          onChange={(e) => setDraft(e.target.value)}
          isInvalid={!!error}
          errorMessage={error}
        />
      </CardBody>

      <CardFooter className="flex flex-col items-start gap-3 border-t border-default-100 bg-default-50/60 px-5 py-4 sm:flex-row sm:items-center dark:bg-default-100/10">
        <p className="min-w-0 flex-1 leading-6 text-default-500">
          用户名长度最大为 17，可以是任意字符。更改用户名需要消耗{' '}
          {POINT_RULES.rename.cost} 萌萌点。
        </p>

        <KunButton
          color="primary"
          variant="solid"
          className="w-full sm:ml-auto sm:w-auto"
          isDisabled={username.trim() === user.name}
          onPress={onOpen}
        >
          保存
        </KunButton>

        <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
          <ModalContent>
            {(onClose) => (
              <>
                <ModalHeader className="flex flex-col gap-1">
                  您确定要更改用户名吗?
                </ModalHeader>
                <ModalBody>
                  <p>
                    更改用户名需要消耗您 {POINT_RULES.rename.cost} 萌萌点,
                    该操作不可撤销
                  </p>
                </ModalBody>
                <ModalFooter>
                  <KunButton variant="light" onPress={onClose}>
                    取消
                  </KunButton>
                  <KunButton
                    color="primary"
                    onPress={() => {
                      handleSave()
                      onClose()
                    }}
                    isPending={loading}
                  >
                    确定
                  </KunButton>
                </ModalFooter>
              </>
            )}
          </ModalContent>
        </Modal>
      </CardFooter>
    </Card>
  )
}
