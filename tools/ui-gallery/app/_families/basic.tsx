'use client'

import { BookOpen, House } from 'lucide-react'
import { Avatar } from '~/components/ui/Avatar'
import { Divider } from '~/components/ui/Divider'
import { Link } from '~/components/ui/Link'
import { Progress } from '~/components/ui/Progress'
import { Skeleton } from '~/components/ui/Skeleton'
import { Spinner } from '~/components/ui/Spinner'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup, GalleryState } from '../_gallery/Cells'

// 头像图片用内联 SVG: 不走网络, 解码时机稳定, 两次截图逐像素一致 (只画色块, 不含文字, 与字体无关)
const AVATAR_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#7dd3fc"/><circle cx="32" cy="26" r="12" fill="#f0abfc"/><rect x="12" y="42" width="40" height="22" rx="11" fill="#a78bfa"/></svg>'
)}`
// 对照页服务器上不存在的地址: 图片加载失败后显示的回退样式
const BROKEN_SRC = '/__gallery_missing_avatar.png'

const single = (
  family: string,
  key: string,
  title: string,
  cases: GalleryCase[]
) => {
  const groups: readonly GalleryGroup[] = [{ key, title, cases }]
  return function Family() {
    return <GalleryCells family={family} groups={groups} />
  }
}

const skeletons: GalleryCase[] = [
  {
    id: 'size-11-full',
    node: <Skeleton className="size-11 shrink-0 rounded-full" />
  },
  {
    id: 'size-8-full',
    node: <Skeleton className="size-8 shrink-0 rounded-full" />
  },
  { id: 'w8-h8-full', node: <Skeleton className="w-8 h-8 rounded-full" /> },
  { id: 'w10-h10-full', node: <Skeleton className="rounded-full w-10 h-10" /> },
  { id: 'h5-w40-xl', node: <Skeleton className="h-5 w-40 rounded-xl" /> },
  { id: 'h4-full-xl', node: <Skeleton className="h-4 w-full rounded-xl" /> },
  { id: 'h9-w20-xl', node: <Skeleton className="h-9 w-20 rounded-xl" /> },
  { id: 'h12-xl', node: <Skeleton className="h-12 rounded-xl" /> },
  { id: 'h12-large', node: <Skeleton className="h-12 rounded-large" /> },
  {
    id: 'h12-full-large',
    node: <Skeleton className="h-12 w-full rounded-large" />
  },
  { id: 'h10-full-xl', node: <Skeleton className="h-10 w-full rounded-xl" /> },
  { id: 'w32-h4-default', node: <Skeleton className="w-32 h-4" /> },
  { id: 'h4-w24-rounded', node: <Skeleton className="h-4 w-24 rounded" /> },
  { id: 'h5-w14-full', node: <Skeleton className="h-5 w-14 rounded-full" /> },
  { id: 'h7-w11-md', node: <Skeleton className="h-7 w-11 rounded-md" /> },
  { id: 'h8-w16-rounded', node: <Skeleton className="h-8 w-16 rounded" /> },
  {
    id: 'wrapper-lg-child',
    node: (
      <Skeleton className="rounded-lg">
        <div className="w-32 h-10 rounded-lg bg-default-300" />
      </Skeleton>
    )
  },
  {
    id: 'user-row',
    node: (
      <div className="flex items-center gap-3">
        <Skeleton className="size-11 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-3">
          <Skeleton className="h-5 w-40 rounded-xl" />
          <Skeleton className="h-4 w-full rounded-xl" />
        </div>
      </div>
    )
  }
].map((item) => ({ width: 240, ...item }))

const spinners: GalleryCase[] = [
  { id: 'default', node: <Spinner /> },
  { id: 'primary-lg', node: <Spinner color="primary" size="lg" /> },
  {
    id: 'loading-block',
    width: 240,
    node: (
      <div className="flex flex-col items-center justify-center gap-2">
        <Spinner color="primary" size="lg" />
        <span className="text-default-500">加载中...</span>
      </div>
    )
  },
  {
    id: 'current-sm-in-text',
    node: (
      <span className="inline-flex items-center gap-2 text-danger">
        <Spinner color="current" size="sm" />
        处理中
      </span>
    )
  }
].map((item) => ({ width: 160, ...item }))

const progresses: GalleryCase[] = [
  {
    id: 'gradient-md-sm-value-label',
    width: 320,
    node: (
      <Progress
        aria-label="发布资源进度"
        classNames={{
          base: 'max-w-full',
          indicator: 'bg-gradient-to-r from-danger-500 to-warning-500'
        }}
        radius="sm"
        showValueLabel={true}
        size="md"
        value={60}
      />
    )
  },
  ...(['default', 'primary', 'success', 'warning', 'danger'] as const).map(
    (color) => ({
      id: `sm-${color}-max`,
      node: (
        <Progress
          aria-label="群发任务的发送进度"
          color={color}
          maxValue={200}
          size="sm"
          value={120}
        />
      )
    })
  ),
  {
    id: 'sm-plain',
    node: <Progress aria-label="上传进度" size="sm" value={40} />
  },
  {
    id: 'w24-sm-primary',
    node: (
      <Progress
        aria-label="上传进度"
        className="w-24"
        color="primary"
        size="sm"
        value={70}
      />
    )
  },
  {
    id: 'h2-primary',
    node: (
      <Progress
        aria-label="萌萌点进度"
        className="h-2"
        color="primary"
        value={42}
      />
    )
  },
  {
    id: 'label-value-label',
    width: 320,
    node: (
      <Progress
        className="max-w-2xl"
        color="primary"
        label="3 秒后跳转"
        showValueLabel
        value={40}
      />
    )
  }
].map((item) => ({ width: 240, ...item }))

const dividers: GalleryCase[] = [
  {
    id: 'bare-between-text',
    node: (
      <div>
        <p>上面的文字</p>
        <Divider />
        <p>下面的文字</p>
      </div>
    )
  },
  {
    id: 'my-4',
    node: (
      <div>
        <p>上面的文字</p>
        <Divider className="my-4" />
        <p>下面的文字</p>
      </div>
    )
  },
  {
    id: 'text-divider-my-8',
    node: (
      <div className="flex items-center justify-center w-full overflow-hidden">
        <Divider className="my-8" />
        <span className="mx-4 whitespace-nowrap text-default-500">或者</span>
        <Divider className="my-8" />
      </div>
    )
  }
].map((item) => ({ width: 300, ...item }))

const avatars: GalleryCase[] = [
  {
    id: 'src-h20-primary',
    node: (
      <Avatar
        className="h-20 w-20"
        color="primary"
        name="鲲"
        src={AVATAR_SRC}
      />
    )
  },
  {
    id: 'src-w8-alt',
    node: <Avatar alt="鲲" className="w-8 h-8 shrink-0" src={AVATAR_SRC} />
  },
  {
    id: 'src-w32-bordered-primary',
    width: 200,
    node: (
      <Avatar
        className="w-32 h-32"
        color="primary"
        isBordered
        src={AVATAR_SRC}
      />
    )
  },
  { id: 'src-size-12', node: <Avatar className="size-12" src={AVATAR_SRC} /> },
  {
    id: 'src-name-default',
    node: <Avatar name="系统消息" src={AVATAR_SRC} />
  },
  {
    id: 'sm-fallback-src',
    node: <Avatar name="K" showFallback size="sm" src={AVATAR_SRC} />
  },
  {
    id: 'sm-fallback-no-src',
    node: <Avatar name="K" showFallback size="sm" />
  },
  {
    id: 'sm-fallback-broken-src',
    node: <Avatar name="K" showFallback size="sm" src={BROKEN_SRC} />
  },
  {
    id: 'name-only-initials',
    node: <Avatar alt="鲲鲲" className="shrink-0" name="鲲鲲" />
  },
  {
    id: 'no-name-no-src',
    node: <Avatar alt="已注销用户" className="shrink-0" />
  },
  {
    id: 'hover-scale-name',
    node: (
      <Avatar
        alt="鲲"
        className="transition-transform duration-200 cursor-pointer shrink-0 hover:scale-110"
        name="鲲"
        src={AVATAR_SRC}
      />
    )
  }
].map((item) => ({ width: 160, padding: 20, ...item }))

const avatarButtons: GalleryCase[] = [
  {
    id: 'bordered-secondary-sm-src',
    node: (
      <Avatar
        as="button"
        className="transition-transform shrink-0"
        color="secondary"
        isBordered
        name="K"
        showFallback
        size="sm"
        src={AVATAR_SRC}
      />
    )
  },
  {
    id: 'bordered-secondary-sm-no-src',
    node: (
      <Avatar
        as="button"
        className="transition-transform shrink-0"
        color="secondary"
        isBordered
        name="K"
        showFallback
        size="sm"
      />
    )
  }
].map((item) => ({ width: 160, padding: 20, states: BUTTON_STATES, ...item }))

const AVATAR_GROUPS: readonly GalleryGroup[] = [
  { key: 'static', title: 'Avatar', cases: avatars },
  { key: 'button', title: 'as="button" isBordered', cases: avatarButtons }
]

const LINK_STATES: readonly GalleryState[] = BUTTON_STATES

const links: GalleryCase[] = [
  { id: 'plain', node: <Link href="/">返回首页</Link> },
  {
    id: 'flex-items-center',
    node: (
      <Link className="flex items-center" href="/">
        使用指南
      </Link>
    )
  },
  {
    id: 'size-4-icon',
    node: (
      <Link aria-label="首页" className="size-4" href="/">
        <House className="size-4" />
      </Link>
    )
  },
  {
    id: 'text-primary-500',
    node: (
      <Link className="text-primary-500" href="/">
        星之梦 ～planetarian～
      </Link>
    )
  },
  {
    id: 'external-anchor-icon',
    node: (
      <Link href="/" isExternal showAnchorIcon>
        wangEditor
      </Link>
    )
  },
  {
    id: 'font-medium-hover-primary',
    node: (
      <Link className="font-medium hover:text-primary-500" href="/">
        星之梦 ～planetarian～
      </Link>
    )
  },
  {
    id: 'sm-underline-always',
    node: (
      <Link href="/" size="sm" underline="always">
        星之梦 ～planetarian～
      </Link>
    )
  },
  {
    id: 'button-like',
    node: (
      <Link
        className="inline-flex items-center justify-center h-10 px-4 transition-opacity rounded-xl bg-primary text-sm text-primary-foreground hover:opacity-80"
        href="/"
      >
        返回首页
      </Link>
    )
  },
  {
    id: 'foreground-title-xl',
    node: (
      <Link className="my-4 text-xl font-bold" color="foreground" href="/">
        管理面板
      </Link>
    )
  },
  {
    id: 'foreground-help-pill',
    width: 300,
    node: (
      <Link
        className="mx-3 mt-3 flex min-h-12 items-center gap-2 rounded-2xl bg-primary-500/10 px-3 text-lg font-semibold"
        color="foreground"
        href="/"
      >
        <BookOpen className="size-5 text-primary-500" />
        <span>帮助文档</span>
      </Link>
    )
  },
  {
    id: 'foreground-flex-1-icon',
    width: 300,
    node: (
      <Link
        className="flex min-w-0 flex-1 items-center gap-2 text-lg font-semibold"
        color="foreground"
        href="/"
      >
        <BookOpen className="size-5 shrink-0 text-primary-500" />
        <span>帮助文档</span>
      </Link>
    )
  },
  {
    id: 'foreground-h1-line-clamp',
    width: 300,
    node: (
      <Link
        className="mb-2 text-2xl font-bold hover:text-primary-500 line-clamp-1"
        color="foreground"
        href="/"
      >
        <h1>一个很长很长的公告标题会被截成一行</h1>
      </Link>
    )
  },
  {
    id: 'breadcrumb-truncate',
    node: (
      <Link
        className="max-w-32 truncate transition-colors hover:text-foreground sm:max-w-96"
        href="/"
      >
        星之梦 ～planetarian～ 雪圆球
      </Link>
    )
  },
  {
    id: 'w-full-semibold',
    node: (
      <Link className="w-full font-semibold" href="/">
        Galgame
      </Link>
    )
  },
  {
    id: 'primary-anchor-icon',
    node: (
      <Link color="primary" href="/" showAnchorIcon>
        查看详细说明
      </Link>
    )
  },
  {
    id: 'text-sm-anchor-icon',
    node: (
      <Link className="text-sm" href="/" showAnchorIcon>
        忘记密码?
      </Link>
    )
  },
  {
    id: 'block-bordered-card',
    width: 300,
    node: (
      <Link
        className="block rounded-large border border-default-200 p-3 transition-colors hover:border-primary-300 hover:bg-default-100"
        href="/"
      >
        <p className="line-clamp-1 break-all text-sm font-medium">
          官方中文版 · 1.25 GB
        </p>
      </Link>
    )
  },
  {
    id: 'block-break-all-external',
    width: 300,
    node: (
      <Link className="block break-all" href="/" isExternal underline="always">
        https://example.com/a/very/long/path/that/should/break/anywhere/index.html
      </Link>
    )
  },
  {
    id: 'inline-ml-1',
    width: 300,
    node: (
      <p className="text-sm">
        注册即表示同意
        <Link className="ml-1" href="/">
          TouchGal 用户协议
        </Link>
      </p>
    )
  },
  {
    id: 'active-nav',
    node: (
      <Link className="text-primary" href="/">
        首页
      </Link>
    )
  }
].map((item) => ({ width: 240, states: LINK_STATES, ...item }))

const disabledLinks: GalleryCase[] = [
  {
    id: 'disabled-anchor-icon',
    width: 240,
    states: ['hover'],
    node: (
      <Link href="/" isDisabled showAnchorIcon>
        链接已失效
      </Link>
    )
  }
]

const LINK_GROUPS: readonly GalleryGroup[] = [
  { key: 'link', title: 'Link', cases: links },
  { key: 'disabled', title: 'isDisabled', cases: disabledLinks }
]

export const SkeletonFamily = single(
  'skeleton',
  'skeleton',
  'Skeleton',
  skeletons
)
export const SpinnerFamily = single('spinner', 'spinner', 'Spinner', spinners)
export const ProgressFamily = single(
  'progress',
  'progress',
  'Progress',
  progresses
)
export const DividerFamily = single('divider', 'divider', 'Divider', dividers)

export const AvatarFamily = () => (
  <GalleryCells family="avatar" groups={AVATAR_GROUPS} />
)

export const LinkFamily = () => (
  <GalleryCells family="link" groups={LINK_GROUPS} />
)
