'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useShallow } from 'zustand/react/shallow'
import { Input } from '~/components/ui/Input'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { Textarea } from '~/components/ui/Textarea'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Edit2 } from 'lucide-react'
import { USER_STATUS_MAP } from '~/constants/user'
import { KUN_ROLE_LABEL } from '~/constants/role'
import { canAssignRole, isSuperAdminRole } from '~/constants/permission'
import { kunFetchPost, kunFetchPut } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { useUserStore } from '~/store/userStore'
import { kunAdminUserChanges } from '~/components/admin/user/changes'
import type { AdminUser } from '~/types/api/admin'
import { KunButton } from '~/components/ui/Button'
import { KunSelect } from '~/components/ui/Select'

interface Props {
  initialUser: AdminUser
  onUpdated?: (user: AdminUser) => void
}

const roleOptions = Object.entries(KUN_ROLE_LABEL).map(([value, label]) => ({
  value: Number(value),
  label
}))

const statusOptions = Object.entries(USER_STATUS_MAP).map(([value, label]) => ({
  value: Number(value),
  label,
  isDisabled: Number(value) === 1
}))

export const UserEdit = ({ initialUser, onUpdated }: Props) => {
  const [user, setUser] = useState<AdminUser>(initialUser)
  const [formUser, setFormUser] = useState<AdminUser>(initialUser)
  const [password, setPassword] = useState('')
  const [resetImageCount, setResetImageCount] = useState(false)
  const [disabling2FA, setDisabling2FA] = useState(false)
  const currentUser = useUserStore(
    useShallow((state) => ({ uid: state.user.uid, role: state.user.role }))
  )
  // 与服务端同一个判定: 只列得出能保存的角色 (当前角色恒在其中)
  const assignableRoles = roleOptions.filter((role) =>
    canAssignRole(currentUser, { current: user.role, next: role.value })
  )
  // 与服务端同一个判定: 超级管理员账号的邮箱、密码、角色、状态与 2FA 不在后台改
  const superAdminTarget = isSuperAdminRole(user.role)
  const { isOpen, onOpen, onClose } = useDisclosure()

  useEffect(() => {
    setUser(initialUser)
    setFormUser(initialUser)
  }, [initialUser])

  const handleChange = (key: keyof AdminUser, value: string | number) => {
    setFormUser((prev) => ({ ...prev, [key]: value }))
  }

  const handleOpen = () => {
    setFormUser(user)
    setPassword('')
    setResetImageCount(false)
    onOpen()
  }

  const handleClose = () => {
    setFormUser(user)
    setPassword('')
    setResetImageCount(false)
    onClose()
  }

  // 输入框填目标值, 请求只带差值 (见 kunAdminUserChanges)
  const pointDelta = formUser.moemoepoint - user.moemoepoint
  const changes = kunAdminUserChanges(user, formUser, {
    password,
    resetImageCount
  })
  const hasChanges = Object.keys(changes).length > 0

  const [updating, setUpdating] = useState(false)
  const handleUpdateUserInfo = async () => {
    setUpdating(true)
    try {
      const res = await kunFetchPut('/admin/user', { uid: user.id, ...changes })
      kunErrorHandler(res, (result) => {
        // 以服务端写后的值为准
        const saved = { ...user, ...result }
        setUser(saved)
        setFormUser(saved)
        setPassword('')
        setResetImageCount(false)
        toast.success('更新用户信息成功')
        onClose()
        onUpdated?.(saved)
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      setUpdating(false)
    }
  }

  const handleDisable2FA = async () => {
    setDisabling2FA(true)
    try {
      const res = await kunFetchPost('/admin/user/2fa/disable', {
        uid: formUser.id
      })
      kunErrorHandler(res, () => {
        setUser((prev) => ({ ...prev, enable2FA: false }))
        setFormUser((prev) => ({ ...prev, enable2FA: false }))
        toast.success('关闭用户两步验证成功')
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      setDisabling2FA(false)
    }
  }

  return (
    <>
      <KunButton
        isIconOnly
        aria-label="编辑用户"
        size="sm"
        variant="light"
        onPress={handleOpen}
      >
        <Edit2 size={16} />
      </KunButton>

      <Modal
        size="2xl"
        scrollBehavior="inside"
        isOpen={isOpen}
        onClose={handleClose}
      >
        <ModalContent>
          <ModalHeader>编辑用户: {formUser.name}</ModalHeader>
          <ModalBody className="gap-4">
            <div className="space-y-1.5 rounded-xl bg-warning-50 px-3 py-2 text-xs leading-5 text-warning-700 dark:bg-warning-500/10 dark:text-warning-400">
              <p>请注意，您的任何更改都会导致该用户重新登录。</p>
              {superAdminTarget && (
                <p>
                  这是超级管理员账号，邮箱、密码、角色、状态与两步验证不能在后台修改。
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="用户 ID" value={String(formUser.id)} isReadOnly />
              <Input
                label="用户名"
                value={formUser.name}
                onChange={(e) => handleChange('name', e.target.value)}
              />
              <Input
                label="邮箱"
                type="email"
                value={formUser.email}
                isDisabled={superAdminTarget}
                onChange={(e) => handleChange('email', e.target.value)}
              />
              {/* KunSelect 只回调选项表里的值: 再点一次已选项清不成 Number('') 即 0, 状态 0 即解封 */}
              <KunSelect
                label="角色"
                isDisabled={superAdminTarget}
                options={assignableRoles}
                value={formUser.role}
                onValueChange={(role) => handleChange('role', role)}
              />
              <KunSelect
                label="状态"
                isDisabled={superAdminTarget}
                options={statusOptions}
                value={formUser.status}
                onValueChange={(status) => handleChange('status', status)}
              />
              <Input
                label="萌萌点"
                type="number"
                value={String(formUser.moemoepoint)}
                description={
                  pointDelta
                    ? `将调整 ${pointDelta > 0 ? '+' : ''}${pointDelta}`
                    : undefined
                }
                onChange={(e) =>
                  handleChange('moemoepoint', Number(e.target.value))
                }
              />
              <Input
                label="今日已用图片"
                value={String(resetImageCount ? 0 : formUser.dailyImageCount)}
                description={
                  resetImageCount
                    ? `保存后清零 (现为 ${formUser.dailyImageCount} 张)`
                    : undefined
                }
                isReadOnly
                endContent={
                  <KunButton
                    size="sm"
                    variant="flat"
                    color={resetImageCount ? 'default' : 'primary'}
                    className="-me-1 h-7 min-w-0 shrink-0 px-2.5 text-xs"
                    onPress={() => setResetImageCount((prev) => !prev)}
                  >
                    {resetImageCount ? '撤销' : '清零'}
                  </KunButton>
                }
              />
              <Input
                label="新密码"
                type="password"
                placeholder="留空则不修改"
                autoComplete="new-password"
                isDisabled={superAdminTarget}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <div className="sm:col-span-2">
                <Textarea
                  label="签名"
                  placeholder="用户个人签名"
                  minRows={2}
                  maxRows={5}
                  value={formUser.bio}
                  onChange={(e) => handleChange('bio', e.target.value)}
                />
              </div>
            </div>
          </ModalBody>
          <ModalFooter>
            <KunButton
              color="warning"
              variant="flat"
              className="mr-auto"
              isDisabled={updating || !formUser.enable2FA || superAdminTarget}
              isPending={disabling2FA}
              onPress={handleDisable2FA}
            >
              关闭两步验证
            </KunButton>
            <KunButton variant="light" onPress={handleClose}>
              取消
            </KunButton>
            <KunButton
              color="primary"
              isDisabled={disabling2FA || !hasChanges}
              isPending={updating}
              onPress={handleUpdateUserInfo}
            >
              保存
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}
