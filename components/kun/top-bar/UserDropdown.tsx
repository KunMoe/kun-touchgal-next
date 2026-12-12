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
  ShoppingBag,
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
import type { ComponentType } from 'react'

// 收支明细的弹窗正文 (./PointLedger, 连同分页列表一族) 不静态导入: 这个文件本身就是登录用户的顶栏要等的
// 懒块 (见 __tests__/user-dropdown-lazy.test.ts), 多进来的每个字节都推迟头像出现。菜单展开时预取, 弹窗
// 打开时挂载; 取不到分块 (断网、发布切换) 不记住这次失败, 下一次展开菜单、打开弹窗或按「重试」重新取
let pointLedgerBody: ComponentType | null = null
let pointLedgerLoad: Promise<ComponentType> | null = null

const loadPointLedger = () => {
  pointLedgerLoad ??= import('./PointLedger').then(
    (module) => (pointLedgerBody = module.PointLedger),
    (error: unknown) => {
      pointLedgerLoad = null
      throw error
    }
  )
  return pointLedgerLoad
}

const preloadPointLedger = () => {
  void loadPointLedger().catch(() => undefined)
}

// 组件包一层再进 state: 直接交给 setState 的函数会被当成更新函数调用
interface LoadedPointLedger {
  Body: ComponentType
}

export const UserDropdown = () => {
  const router = useRouter()
  const user = useUserStore((state) => state.user)
  const signOut = useKunSignOut()
  const [loading, setLoading] = useState(false)
  const { isOpen, onOpen, onOpenChange } = useDisclosure()
  const pointLedgerModal = useDisclosure()
  const [pointLedger, setPointLedger] = useState<LoadedPointLedger | null>(null)
  // 分块到齐之前弹窗里画什么: 加载中、失败 (带重试)、失败后重试在途 (按钮留在原地, 焦点不丢)
  const [pointLedgerChunk, setPointLedgerChunk] = useState<
    'loading' | 'failed' | 'retrying'
  >('loading')

  const requestPointLedger = (pending: 'loading' | 'retrying') => {
    // 菜单展开时预取到了就在这次按压里直接换上, 不闪一下占位
    if (pointLedgerBody) {
      setPointLedger({ Body: pointLedgerBody })
      return
    }
    setPointLedgerChunk(pending)
    void loadPointLedger().then(
      (Body) => setPointLedger({ Body }),
      () => setPointLedgerChunk('failed')
    )
  }

  const openPointLedger = () => {
    if (!pointLedger) {
      requestPointLedger('loading')
    }
    pointLedgerModal.onOpen()
  }
  const PointLedgerBody = pointLedger?.Body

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
      <Dropdown
        placement="bottom-end"
        shouldBlockScroll={false}
        onOpenChange={(open) => {
          if (open) {
            preloadPointLedger()
          }
        }}
      >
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
            textValue="萌萌点 收支明细"
            key="moemoepoint"
            startContent={<Lollipop className="size-4" />}
            endContent={user.moemoepoint}
            onPress={openPointLedger}
          >
            萌萌点
            {/* 菜单项的读屏名只取标题这一段 (useMenuItem 的 aria-labelledby), 右侧的余额不在其中:
                补上余额与这一项做什么, 看得见的仍只有「萌萌点」 */}
            <span className="sr-only">{` ${user.moemoepoint}, 查看收支明细`}</span>
          </DropdownItem>
          <DropdownItem
            key="shop"
            href="/shop"
            startContent={<ShoppingBag className="size-4" />}
          >
            萌萌点商店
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

      {/* 正文在弹窗里滚动 (inside): 小屏上列表不把「关闭」挤出屏幕 */}
      <Modal
        isOpen={pointLedgerModal.isOpen}
        onOpenChange={pointLedgerModal.onOpenChange}
        placement="center"
        scrollBehavior="inside"
      >
        <ModalContent>
          {(onClose) => (
            <>
              <ModalHeader className="flex flex-col gap-1">
                萌萌点收支明细
              </ModalHeader>
              <ModalBody>
                {PointLedgerBody ? (
                  <PointLedgerBody />
                ) : pointLedgerChunk === 'loading' ? (
                  <p className="py-12 text-center text-default-500">
                    正在获取收支明细...
                  </p>
                ) : (
                  <div className="space-y-3 py-12 text-center">
                    <p role="alert" className="text-danger">
                      收支明细加载失败, 请稍后重试
                    </p>
                    <KunButton
                      variant="flat"
                      isPending={pointLedgerChunk === 'retrying'}
                      onPress={() => requestPointLedger('retrying')}
                    >
                      重试
                    </KunButton>
                  </div>
                )}
              </ModalBody>
              <ModalFooter>
                <KunButton variant="light" onPress={onClose}>
                  关闭
                </KunButton>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </>
  )
}
