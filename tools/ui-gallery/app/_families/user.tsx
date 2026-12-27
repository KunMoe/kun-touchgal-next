'use client'

import Link from 'next/link'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Tooltip } from '~/components/ui/Tooltip'
import { User } from '~/components/ui/User'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import {
  GALLERY_AVATAR_SRC,
  GALLERY_BROKEN_SRC,
  GALLERY_LOGO_SRC
} from './media'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

const noop = () => {}

// KunUserCard (components/kun/floating-card/KunUserCard.tsx) 的样子。名片在站点上是自己取数的动态模块,
// 对照页取不到, 这里照它的结构写成静态的: 关注按钮是 FollowButton 里的那个 KunButton,
// 三格统计是 KunUserStatCard 的结构
const STATS = [
  { value: 128, label: '关注者' },
  { value: 12, label: 'Galgame 数' },
  { value: 36, label: '资源数' }
]

const UserCard = () => (
  <div className="p-2 w-[300px]">
    <div className="flex items-center justify-between">
      <User
        name="鲲"
        description="喜欢纯爱与悬疑, 常驻资源区"
        avatarProps={{
          src: GALLERY_AVATAR_SRC,
          isBordered: true,
          color: 'secondary',
          className: 'w-12 h-12 shrink-0'
        }}
        className="mb-2"
      />
      <KunButton
        startContent={<Plus className="size-4" />}
        color="primary"
        variant="flat"
        fullWidth={false}
        onPress={noop}
      >
        关注
      </KunButton>
    </div>

    <div className="grid grid-cols-3 gap-3 mt-4">
      {STATS.map((stat) => (
        <div
          key={stat.label}
          className="p-2 text-center border shadow border-default-200 rounded-2xl bg-background/30"
        >
          <p className="font-semibold">{stat.value.toLocaleString('zh-CN')}</p>
          <p className="text-xs text-default-500">{stat.label}</p>
        </div>
      ))}
    </div>
  </div>
)

// KunUser (components/kun/floating-card/KunUser.tsx) 独立出现时的样子: 套在 KunUserCardTooltip 里的一个
// 链接, 焦点环在链接上。名片在提示第一次打开时才请求 (content 先是 null)。头像的 name / alt 是 KunUser
// 算出来的首字, className 是它写死的那一串
const KunUserCell = ({ src }: { src?: string }) => {
  const [isCardRequested, setIsCardRequested] = useState(false)

  return (
    <Tooltip
      showArrow
      delay={500}
      closeDelay={200}
      content={isCardRequested ? <UserCard /> : null}
      onOpenChange={(isOpen) => {
        if (isOpen) {
          setIsCardRequested(true)
        }
      }}
      classNames={{
        content: ['bg-background/70 backdrop-blur-md']
      }}
    >
      <Link
        href="/"
        prefetch={false}
        className="inline-flex rounded-(--heroui-radius-small) focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <User
          name="鲲"
          description="已发布资源 3 个"
          avatarProps={{
            name: '鲲',
            alt: '鲲',
            className:
              'transition-transform duration-200 cursor-pointer shrink-0 hover:scale-110',
            src
          }}
          className="cursor-pointer"
        />
      </Link>
    </Tooltip>
  )
}

// 悬停对着头像 (它自己带 hover:scale-110), 不对着整块 User 的中心 (那里是文字)
const AVATAR_TARGET = '[class~="hover:scale-110"]'

// 名片提示约 340×150: 触发元素居中、上下各留 176px, 提示不论开在上方还是下方都落在自己格子里,
// 不压到相邻格子 (截图范围是格子与弹层的并集)。提示 delay 500ms、打开后才取名片: 每个状态等 1000ms 再截
// (waitMs), 悬停态里才有名片
const CARD_ROOM = {
  display: 'flex',
  justifyContent: 'center',
  paddingBlock: 176
} as const

const kunUser: GalleryCase[] = [
  {
    id: 'u-kunuser',
    target: AVATAR_TARGET,
    node: (
      <div style={CARD_ROOM}>
        <KunUserCell src={GALLERY_AVATAR_SRC} />
      </div>
    )
  },
  {
    id: 'u-kunuser-nosrc',
    target: AVATAR_TARGET,
    node: (
      <div style={CARD_ROOM}>
        <KunUserCell />
      </div>
    )
  }
].map((item) => ({
  width: 360,
  states: BUTTON_STATES,
  waitMs: 1000,
  ...item
}))

const plain: GalleryCase[] = [
  // 名片 (KunUserCard)
  { id: 'u-card', width: 340, node: <UserCard /> },
  // 资源页的「官方」分区标题 (components/game/resource/Tabs.tsx)
  {
    id: 'u-official',
    node: (
      <Link href="/">
        <User
          avatarProps={{
            src: GALLERY_LOGO_SRC,
            radius: 'none',
            classNames: {
              base: 'bg-transparent'
            }
          }}
          description="TouchGal 官方提供的 Galgame 下载资源"
          name="TouchGal 官方 (推荐下载)"
        />
      </Link>
    )
  },
  // 同一处的「社区」与「补丁」分区标题
  {
    id: 'u-plain',
    node: (
      <Link target="_blank" href="https://www.moyu.moe/">
        <User
          avatarProps={{
            src: GALLERY_LOGO_SRC,
            classNames: {
              base: 'bg-transparent'
            }
          }}
          description="来自 TouchGal 用户自行发布的下载资源"
          name="TouchGal 社区下载资源"
        />
      </Link>
    )
  },
  // 鲲补丁资源的发布者 (components/game/resource/kun/KunResourceDownload.tsx): 头像加载成功与失败
  {
    id: 'u-download',
    node: (
      <div className="flex justify-between">
        <Link target="_blank" href="https://www.moyu.moe/">
          <User
            name="鲲 Galgame"
            description="鲲 Galgame"
            avatarProps={{
              showFallback: true,
              src: GALLERY_AVATAR_SRC,
              name: '鲲'
            }}
          />
        </Link>
      </div>
    )
  },
  {
    id: 'u-download-broken',
    node: (
      <div className="flex justify-between">
        <Link target="_blank" href="https://www.moyu.moe/">
          <User
            name="鲲 Galgame"
            description="鲲 Galgame"
            avatarProps={{
              showFallback: true,
              src: GALLERY_BROKEN_SRC,
              name: '鲲'
            }}
          />
        </Link>
      </div>
    )
  },
  // 标签 / 会社详情页上创建者已注销 (components/tag/detail/Container.tsx 等): 没有 avatarProps
  {
    id: 'u-deleted',
    node: <User name="已注销用户" description={<>创建于 3 天前</>} />
  }
].map((item) => ({ width: 300, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'kun-user', title: 'KunUser (带名片提示)', cases: kunUser },
  { key: 'plain', title: '调用点', cases: plain }
]

export const UserFamily = () => <GalleryCells family="user" groups={GROUPS} />
