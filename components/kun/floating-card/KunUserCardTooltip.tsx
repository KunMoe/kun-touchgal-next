'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Tooltip } from '~/components/ui/Tooltip'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { kunLazy } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { KunUserCardSkeleton } from './KunUserCardSkeleton'
import type { ReactElement } from 'react'

// 分块没取到: 气泡里说一句, 不出 toast (名片是悬停带出来的)。气泡下次打开是新的实例, 会重新取
const KunUserCard = kunLazy(
  () => import('./KunUserCard').then((module) => module.default),
  {
    fallback: <KunUserCardSkeleton />,
    failed: () => (
      <div className="w-[300px] p-2 text-sm text-default-500">
        用户信息加载失败, 请稍后重试
      </div>
    )
  }
)

// 名片打开时预热
const UnfollowDialog = kunLazy(
  () =>
    import('~/components/user/follow/UnfollowDialog').then(
      (module) => module.UnfollowDialog
    ),
  { failed: kunLazyDialogFailed }
)

export const preloadKunUserCard = () => {
  void KunUserCard.preload()
}

interface Props {
  uid: number
  children: ReactElement
}

// 取消关注的确认弹窗写在名片外面: 鼠标移向弹窗就离开了名片, 写在里面会随名片一起卸载。弹窗打开的同时
// 收起名片, 它的层级比弹窗高, 留着会盖住弹窗里的按钮
export const KunUserCardTooltip = ({ uid, children }: Props) => {
  const [isCardOpen, setIsCardOpen] = useState(false)
  // 按过「已关注」才有值, 关上弹窗也留着: 弹窗要挂到退场动画放完
  const [unfollowName, setUnfollowName] = useState<string | null>(null)
  const {
    isOpen: isConfirming,
    onOpen: onOpenConfirm,
    onClose: onCloseConfirm
  } = useDisclosure()

  return (
    <>
      <Tooltip
        showArrow
        delay={500}
        closeDelay={200}
        content={
          <KunUserCard
            uid={uid}
            onUnfollowPress={(name) => {
              setIsCardOpen(false)
              setUnfollowName(name)
              onOpenConfirm()
            }}
          />
        }
        isOpen={isCardOpen}
        onOpenChange={(isOpen) => {
          // 名片退场途中鼠标又移回来, 不在弹窗上面重新打开
          setIsCardOpen(isOpen && !isConfirming)
          if (isOpen) {
            void UnfollowDialog.preload()
          }
        }}
        classNames={{
          content: ['bg-background/70 backdrop-blur-md']
        }}
      >
        {children}
      </Tooltip>

      {unfollowName !== null &&
        createPortal(
          // 头像可能在整张是链接的卡片里 (通知、私信、资源)。弹窗里的点击沿组件树冒泡, 不拦下会触发跳转
          <div role="presentation" onClick={(event) => event.stopPropagation()}>
            <UnfollowDialog
              uid={uid}
              name={unfollowName}
              isOpen={isConfirming}
              onClose={onCloseConfirm}
            />
          </div>,
          document.body
        )}
    </>
  )
}
