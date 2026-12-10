'use client'

import { Database, Folder, MessageSquare } from 'lucide-react'
import { Chip } from '~/components/ui/Chip'
import { Link } from '~/components/ui/Link'
import {
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  KunCardLink
} from '~/components/ui/Card'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

const noop = () => {}

// 设置页的卡片外观 (components/settings/user/*.tsx 共用的那一串类名)
const SETTINGS_CARD =
  'w-full overflow-hidden rounded-[22px] border border-default-200/60 bg-background text-sm shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]'

// components/galgame/Card.tsx 的 CARD_CLASS_NAME
const GALGAME_CARD =
  'group flex h-full w-full flex-col overflow-hidden rounded-[22px] border border-default-200/60 bg-background shadow-[0_12px_32px_rgba(15,23,42,0.05)] transition-[box-shadow,transform,scale] duration-300 hover:shadow-[0_16px_42px_rgba(15,23,42,0.08)] motion-reduce:transition-none dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]'

// 封面用固定的渐变块代替图片: 不依赖网络与解码时机, 截图可复现 (KunImage 不在对照范围内)
const FakeBanner = () => (
  <div className="relative w-full overflow-hidden bg-default-100">
    <div
      className="w-full"
      style={{
        aspectRatio: '16/9',
        backgroundImage:
          'linear-gradient(135deg, #93c5fd, #c4b5fd 55%, #f9a8d4)'
      }}
    />
  </div>
)

const plain: GalleryCase[] = [
  {
    id: 'default-three-parts',
    node: (
      <Card>
        <CardHeader>标题区</CardHeader>
        <CardBody>
          <p className="text-sm text-default-500">卡片默认的内边距与阴影</p>
        </CardBody>
        <CardFooter>底部区</CardFooter>
      </Card>
    )
  },
  {
    id: 'body-only',
    node: (
      <Card>
        <CardBody>只有 CardBody 的卡片</CardBody>
      </Card>
    )
  },
  {
    id: 'w-full-space-y-3',
    node: (
      <Card className="w-full">
        <CardBody className="space-y-3">
          <p className="font-semibold">资源评论</p>
          <p className="text-sm text-default-500">
            使用资源前请认真阅读资源简介
          </p>
        </CardBody>
      </Card>
    )
  },
  {
    id: 'header-col-start',
    node: (
      <Card>
        <CardHeader className="flex-col items-start">
          <h2 className="text-lg font-semibold">资源评论</h2>
          <p className="text-sm text-default-500">共 12 条</p>
        </CardHeader>
        <CardBody>正文</CardBody>
      </Card>
    )
  },
  {
    id: 'shadow-none-bordered',
    node: (
      <Card shadow="none" className="border border-default-200">
        <CardBody>下载链接 1</CardBody>
      </Card>
    )
  },
  {
    id: 'nested-in-body',
    node: (
      <Card>
        <CardBody className="space-y-3">
          <Card shadow="none" className="border border-default-200">
            <CardBody>链接 A</CardBody>
          </Card>
          <Card shadow="none" className="border border-default-200">
            <CardBody>链接 B</CardBody>
          </Card>
        </CardBody>
      </Card>
    )
  },
  {
    id: 'p1-sm-p8-tab',
    width: 360,
    node: (
      <Card className="p-1 sm:p-8">
        <CardHeader className="p-4">
          <h2 className="text-2xl font-medium">评论</h2>
        </CardHeader>
        <CardBody>标签页的外层卡片</CardBody>
      </Card>
    )
  },
  {
    id: 'm-auto-w80-auth',
    width: 360,
    node: (
      <Card className="m-auto w-80">
        <CardHeader className="flex flex-col gap-2 p-6">
          <h1 className="text-2xl font-bold">找回密码</h1>
          <p className="text-sm text-default-500">输入邮箱或用户名</p>
        </CardHeader>
        <CardBody className="px-6 pb-6">表单区</CardBody>
      </Card>
    )
  },
  {
    id: 'ring-selected',
    padding: 20,
    node: (
      <Card className="ring-2 ring-primary-300">
        <CardBody>批量操作中被选中的卡片</CardBody>
      </Card>
    )
  },
  {
    id: 'ring-offset-highlight',
    padding: 20,
    node: (
      <Card className="ring-2 ring-primary ring-offset-2 ring-offset-background">
        <CardBody>深链定位到的评论</CardBody>
      </Card>
    )
  },
  {
    id: 'header-p0-body-p0',
    node: (
      <Card>
        <CardHeader className="p-0">
          <div className="h-10 w-full bg-default-200" />
        </CardHeader>
        <CardBody className="p-0">
          <div className="h-10 w-full bg-default-100" />
        </CardBody>
      </Card>
    )
  },
  {
    id: 'overflow-clip-form',
    node: (
      <Card className="w-full overflow-clip">
        <CardHeader className="flex flex-col items-start gap-1">
          <h1 className="text-2xl">发布 Galgame</h1>
        </CardHeader>
        <CardBody>表单区</CardBody>
      </Card>
    )
  }
].map((item) => ({ width: 320, ...item }))

const styled: GalleryCase[] = [
  {
    id: 'settings',
    width: 360,
    node: (
      <Card className={SETTINGS_CARD}>
        <CardHeader className="flex-col items-start gap-1 px-5 pb-0 pt-5">
          <h2 className="text-xl font-semibold text-foreground">用户名</h2>
          <p className="max-w-2xl leading-6 text-default-500">
            修改用户名需要消耗萌萌点
          </p>
        </CardHeader>
        <CardBody className="space-y-4 overflow-visible px-5 py-4">
          <div className="h-10 rounded-xl bg-default-100" />
        </CardBody>
        <CardFooter className="border-t border-default-100 bg-default-50/60 px-5 py-4 text-default-500 dark:bg-default-100/10">
          用户名长度最多 17 个字符
        </CardFooter>
      </Card>
    )
  },
  {
    id: 'settings-danger-border',
    width: 360,
    node: (
      <Card className="w-full overflow-hidden rounded-[22px] border border-danger/20 bg-background text-sm shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
        <CardHeader className="flex-col items-start gap-1 px-5 pb-0 pt-5">
          <h2 className="text-xl font-semibold text-foreground">重置</h2>
        </CardHeader>
        <CardBody className="px-5 py-4">危险操作区</CardBody>
      </Card>
    )
  },
  {
    id: 'hero-gradient',
    node: (
      <div className="h-32">
        <Card className="h-full border-none bg-gradient-to-br from-primary-500/10 via-secondary-500/10 to-success-500/10">
          <CardBody>首页卡片的渐变底</CardBody>
        </Card>
      </div>
    )
  },
  {
    id: 'carousel-blur',
    node: (
      <div
        className="relative h-40 overflow-hidden rounded-2xl"
        style={{ backgroundImage: 'linear-gradient(135deg, #fda4af, #93c5fd)' }}
      >
        <Card className="absolute border-none bottom-4 left-4 right-4 bg-background/80 backdrop-blur-md">
          <div className="p-4 text-sm">轮播图上的毛玻璃卡片</div>
        </Card>
      </div>
    )
  },
  {
    id: 'carousel-transparent',
    node: (
      <Card
        className="bg-transparent border-none shadow-none"
        style={{ height: 120 }}
      >
        <CardBody>透明卡片</CardBody>
      </Card>
    )
  },
  {
    id: 'footer-anchor-link',
    width: 360,
    node: (
      <Card className={SETTINGS_CARD}>
        <CardBody className="px-5 py-4">帮助说明</CardBody>
        <CardFooter className="justify-end px-5 py-3">
          <Link showAnchorIcon className="text-sm" href="/">
            了解更多
          </Link>
        </CardFooter>
      </Card>
    )
  }
].map((item) => ({ width: 320, ...item }))

// 可按压 / 整张是链接的卡片: 截 hover / press / focus
const pressable: GalleryCase[] = [
  {
    id: 'galgame-card',
    width: 280,
    node: (
      <KunCardLink href="/" prefetch={false} className={GALGAME_CARD}>
        <FakeBanner />
        <CardBody className="flex flex-1 flex-col gap-2 p-3 sm:gap-3 sm:p-4">
          <h2 className="text-base font-bold leading-tight tracking-wide text-foreground transition-colors line-clamp-2 sm:text-lg group-hover:text-primary-500">
            星之梦 ～planetarian～
          </h2>
          <div className="flex flex-wrap gap-1">
            <Chip size="sm" variant="flat">
              PC
            </Chip>
            <Chip size="sm" variant="flat" color="primary">
              简体中文
            </Chip>
          </div>
        </CardBody>
      </KunCardLink>
    )
  },
  {
    id: 'message-row',
    node: (
      <KunCardLink
        href="/"
        prefetch={false}
        className="w-full border border-default-100 dark:border-default-200"
      >
        <CardBody className="flex flex-row items-center gap-4">
          <MessageSquare className="size-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <p className="font-semibold">鲲 回复了你的评论</p>
            <p className="text-sm text-default-500 line-clamp-1">
              感谢分享, 资源已经下载好了
            </p>
          </div>
        </CardBody>
      </KunCardLink>
    )
  },
  {
    id: 'resource-gap2',
    node: (
      <KunCardLink href="/" prefetch={false} className="w-full">
        <CardBody className="gap-2">
          <div className="flex items-center gap-2">
            <Database className="size-4" />
            <span className="font-semibold">官方中文版</span>
          </div>
          <p className="text-sm text-default-500">1.25 GB · 3 天前</p>
        </CardBody>
      </KunCardLink>
    )
  },
  {
    id: 'folder-pressable',
    node: (
      // 真实页面里收藏夹卡片放在 grid 里被拉满一格; 单独放时可按压的卡片只有内容宽
      <div className="grid grid-cols-1">
        <Card isPressable onPress={noop} className="">
          <CardHeader className="flex justify-between">
            <div className="flex items-center gap-2">
              <Folder className="w-4 h-4" />
              <span className="font-semibold">我的收藏</span>
            </div>
          </CardHeader>
          <CardBody className="justify-between gap-2">
            <p className="text-sm text-default-500 line-clamp-2">
              还没有添加描述
            </p>
            <span className="text-sm">12 个 Galgame</span>
          </CardBody>
        </Card>
      </div>
    )
  },
  {
    id: 'folder-pressable-selected',
    node: (
      // 真实页面里收藏夹卡片放在 grid 里被拉满一格; 单独放时可按压的卡片只有内容宽
      <div className="grid grid-cols-1">
        <Card isPressable onPress={noop} className="border-primary">
          <CardHeader className="flex justify-between">
            <div className="flex items-center gap-2">
              <Folder className="w-4 h-4" />
              <span className="font-semibold">已选中的收藏夹</span>
            </div>
          </CardHeader>
          <CardBody className="gap-2">
            <span className="text-sm">3 个 Galgame</span>
          </CardBody>
        </Card>
      </div>
    )
  }
].map((item) => ({ width: 320, states: BUTTON_STATES, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  {
    key: 'plain',
    title: 'Card / CardHeader / CardBody / CardFooter',
    cases: plain
  },
  { key: 'styled', title: '调用点的类名覆盖', cases: styled },
  { key: 'pressable', title: 'KunCardLink 与 isPressable', cases: pressable }
]

export const CardFamily = () => <GalleryCells family="card" groups={GROUPS} />
