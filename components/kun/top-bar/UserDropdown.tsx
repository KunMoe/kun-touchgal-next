'use client'

import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger
} from '~/components/ui/Dropdown'
import { Avatar } from '~/components/ui/Avatar'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import {
  ArrowLeftRight,
  CalendarCheck,
  CircleHelp,
  LogOut,
  Lollipop,
  Settings,
  Sparkles,
  UserRound
} from 'lucide-react'
import { useUserStore } from '~/store/userStore'
import { patchKunUser } from '~/store/session'
import { useKunSignOut } from '~/hooks/useKunSession'
import { useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import { isKunTransportFailure, kunFetchPost } from '~/utils/kunFetch'
import toast from 'react-hot-toast'
import { showKunSooner } from '~/components/kun/Sooner'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { NSFWSwitcher, NSFWSwitcherLabel } from './NSFWSwitcher'
import { KunButton } from '~/components/ui/Button'

export const UserDropdown = () => {
  const router = useRouter()
  const user = useUserStore((state) => state.user)
  const signOut = useKunSignOut()
  const [loading, setLoading] = useState(false)
  const { isOpen, onOpen, onOpenChange } = useDisclosure()

  const handleLogOut = async () => {
    setLoading(true)
    const res = await kunFetchPost('/user/status/logout')
    setLoading(false)
    // 请求没有得到 2xx 应答时会话可能还在, 保留登录态; 处理器答复「未登录」同样算已登出
    if (typeof res === 'string' && isKunTransportFailure(res)) {
      toast.error(`退出登录失败: ${res}`)
      return
    }
    // 本机已经退出。服务端那条会话没能确认已吊销 (revokeConfirmed: false, 登出时会话服务
    // 不可用) 就换一句提示
    signOut(
      typeof res !== 'string' && res.revokeConfirmed === false
        ? 'manual-unconfirmed'
        : 'manual'
    )
  }

  const [checking, setChecking] = useState(false)
  const handleCheckIn = async () => {
    if (checking) {
      return
    }

    setChecking(true)
    const res = await kunFetchPost('/user/status/check-in')
    kunErrorHandler(res, (value) => {
      showKunSooner(
        value
          ? `签到成功! 您今天获得了 ${value.randomMoemoepoints} 萌萌点`
          : '您的运气不好...今天没有获得萌萌点...'
      )
      patchKunUser({
        dailyCheckIn: 1,
        moemoepointDelta: value.randomMoemoepoints
      })
    })
    setChecking(false)
  }

  return (
    <>
      <Dropdown placement="bottom-end" shouldBlockScroll={false}>
        <DropdownTrigger>
          <Avatar
            isBordered
            as="button"
            className="transition-transform shrink-0"
            color="secondary"
            name={user.name.charAt(0).toUpperCase()}
            size="sm"
            src={user.avatar}
            showFallback
          />
        </DropdownTrigger>
        <DropdownMenu
          aria-label="Profile Actions"
          disabledKeys={user.dailyCheckIn ? ['check'] : []}
        >
          <DropdownItem
            isReadOnly
            key="username"
            textValue="用户名"
            className="cursor-default data-[hover=true]:bg-background"
          >
            <p className="font-semibold">{user.name}</p>
          </DropdownItem>
          <DropdownItem
            isReadOnly
            textValue="萌萌点"
            key="moemoepoint"
            className="cursor-default data-[hover=true]:bg-background"
            startContent={<Lollipop className="size-4" />}
            endContent={user.moemoepoint}
          >
            萌萌点
          </DropdownItem>
          <DropdownItem
            key="profile"
            href={`/user/${user.uid}/comment`}
            startContent={<UserRound className="size-4" />}
          >
            用户主页
          </DropdownItem>
          <DropdownItem
            key="settings"
            onPress={() => router.push('/settings/user')}
            startContent={<Settings className="size-4" />}
          >
            信息设置
          </DropdownItem>
          <DropdownItem
            key="help_and_feedback"
            onPress={() => router.push(`/doc/notice/feedback`)}
            startContent={<CircleHelp className="size-4" />}
          >
            帮助与反馈
          </DropdownItem>
          <DropdownItem
            textValue="网站内容显示"
            key="nsfw_toggle"
            startContent={<ArrowLeftRight className="size-4" />}
            submenu={<NSFWSwitcher />}
          >
            <NSFWSwitcherLabel />
          </DropdownItem>
          <DropdownItem
            key="logout"
            color="danger"
            startContent={<LogOut className="size-4" />}
            onPress={onOpen}
          >
            退出登录
          </DropdownItem>

          <DropdownItem
            key="check"
            textValue="今日签到"
            color="secondary"
            startContent={<CalendarCheck className="size-4" />}
            endContent={
              user.dailyCheckIn ? (
                <span className="text-xs">签到过啦</span>
              ) : (
                <Sparkles className="size-5 text-secondary-500" />
              )
            }
            onPress={handleCheckIn}
          >
            今日签到
          </DropdownItem>
        </DropdownMenu>
      </Dropdown>

      <Modal isOpen={isOpen} onOpenChange={onOpenChange} placement="center">
        <ModalContent>
          {(onClose) => (
            <>
              <ModalHeader className="flex flex-col gap-1">
                您确定要登出网站吗?
              </ModalHeader>
              <ModalBody>
                <p>
                  登出将会清除您的登录状态, 但是不会清除您的编辑草稿 (Galgame,
                  回复等), 您可以稍后继续登录
                </p>
              </ModalBody>
              <ModalFooter>
                <KunButton color="danger" variant="light" onPress={onClose}>
                  关闭
                </KunButton>
                <KunButton
                  color="primary"
                  onPress={() => {
                    handleLogOut()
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
    </>
  )
}
