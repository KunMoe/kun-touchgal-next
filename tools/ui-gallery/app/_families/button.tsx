'use client'

import {
  ArrowDownAZ,
  ArrowLeft,
  ArrowUp,
  ArrowUpAZ,
  BadgeCheck,
  Bell,
  Bold,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Edit2,
  ExternalLink,
  Folder,
  Gamepad2,
  Heart,
  Home,
  LogIn,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Shield,
  Sparkles,
  Star,
  Tag,
  ThumbsUp,
  Trash2,
  TriangleAlert,
  Upload,
  Users,
  X
} from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { KunLinkButton } from '~/components/ui/LinkButton'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { KunButtonProps } from '~/components/ui/Button'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

const noop = () => {}

type Color = NonNullable<KunButtonProps['color']>
type Variant = NonNullable<KunButtonProps['variant']>

// 调用点实际出现过的 color × variant 组合 (usage 盘点); 没写 variant 的就是 solid
const PAIRS: readonly [Color, Variant][] = [
  ['default', 'solid'],
  ['default', 'flat'],
  ['default', 'light'],
  ['default', 'bordered'],
  ['default', 'ghost'],
  ['default', 'shadow'],
  ['primary', 'solid'],
  ['primary', 'flat'],
  ['primary', 'light'],
  ['primary', 'bordered'],
  ['primary', 'shadow'],
  ['danger', 'solid'],
  ['danger', 'flat'],
  ['danger', 'light'],
  ['danger', 'bordered'],
  ['warning', 'solid'],
  ['warning', 'flat'],
  ['success', 'solid'],
  ['success', 'flat'],
  ['success', 'shadow'],
  ['secondary', 'solid'],
  ['secondary', 'flat']
]

// size="sm" 出现过的组合
const SM_PAIRS: readonly [Color, Variant][] = [
  ['default', 'flat'],
  ['default', 'light'],
  ['default', 'ghost'],
  ['default', 'shadow'],
  ['primary', 'solid'],
  ['primary', 'flat'],
  ['primary', 'light'],
  ['primary', 'shadow'],
  ['danger', 'solid'],
  ['danger', 'flat'],
  ['danger', 'light'],
  ['danger', 'bordered'],
  ['success', 'solid'],
  ['success', 'flat'],
  ['warning', 'flat'],
  ['secondary', 'solid'],
  ['secondary', 'flat']
]

const button = (
  id: string,
  node: GalleryCase['node'],
  width = 200
): GalleryCase => ({ id, node, width, states: BUTTON_STATES })

const matrix: GalleryCase[] = PAIRS.map(([color, variant]) =>
  button(
    `${color}-${variant}`,
    <KunButton color={color} variant={variant} onPress={noop}>
      确定
    </KunButton>,
    140
  )
)

const sizes: GalleryCase[] = [
  ...SM_PAIRS.map(([color, variant]) =>
    button(
      `sm-${color}-${variant}`,
      <KunButton color={color} variant={variant} size="sm" onPress={noop}>
        确定
      </KunButton>,
      140
    )
  ),
  button(
    'lg-primary-solid',
    <KunButton color="primary" size="lg" onPress={noop}>
      点击跳转
    </KunButton>
  ),
  button(
    'lg-primary-shadow',
    <KunButton color="primary" size="lg" variant="shadow" onPress={noop}>
      点击跳转
    </KunButton>
  ),
  button(
    'lg-default-bordered',
    <KunButton size="lg" variant="bordered" onPress={noop}>
      返回首页
    </KunButton>
  ),
  button(
    'lg-flat-radius-lg',
    <KunButton
      className="text-sm ml-auto"
      radius="lg"
      size="lg"
      variant="flat"
      onPress={noop}
    >
      重置筛选
    </KunButton>
  )
]

const iconOnly: GalleryCase[] = [
  button(
    'bordered-sm',
    <KunButton isIconOnly size="sm" variant="bordered" aria-label="分享">
      <Share2 className="size-4" />
    </KunButton>,
    120
  ),
  button(
    'light-md-icon6',
    <KunButton isIconOnly variant="light" aria-label="粗体">
      <Bold className="size-6" />
    </KunButton>,
    120
  ),
  button(
    'danger-light-sm',
    <KunButton
      color="danger"
      isIconOnly
      size="sm"
      variant="light"
      aria-label="删除"
    >
      <Trash2 size={16} />
    </KunButton>,
    120
  ),
  button(
    'light-sm',
    <KunButton isIconOnly size="sm" variant="light" aria-label="编辑">
      <Edit2 size={16} />
    </KunButton>,
    120
  ),
  button(
    'primary-flat',
    <KunButton color="primary" isIconOnly variant="flat" aria-label="添加">
      <Plus className="w-4 h-4" />
    </KunButton>,
    120
  ),
  button(
    'primary-solid',
    <KunButton color="primary" isIconOnly aria-label="下载">
      <Download className="size-4" />
    </KunButton>,
    120
  ),
  button(
    'primary-light',
    <KunButton color="primary" isIconOnly variant="light" aria-label="上一页">
      <ChevronLeft className="w-4 h-4" />
    </KunButton>,
    120
  ),
  button(
    'default-flat',
    <KunButton isIconOnly variant="flat" aria-label="刷新">
      <RefreshCw className="size-4" />
    </KunButton>,
    120
  ),
  button(
    'back-to-top',
    <KunButton color="primary" isIconOnly aria-label="回到顶部">
      <ArrowUp className="w-6 h-6" />
    </KunButton>,
    120
  ),
  button(
    'danger-solid-full-sm',
    <KunButton
      className="opacity-70 hover:opacity-100"
      color="danger"
      isIconOnly
      radius="full"
      size="sm"
      variant="solid"
      aria-label="移出收藏夹"
    >
      <Trash2 className="size-4" />
    </KunButton>,
    120
  ),
  button(
    'light-full-size8',
    <KunButton
      className="size-8 min-w-8 shrink-0"
      isIconOnly
      radius="full"
      variant="light"
      aria-label="关闭"
    >
      <X className="size-4" />
    </KunButton>,
    120
  ),
  button(
    'light-sm-muted',
    <KunButton
      className="text-default-500"
      isIconOnly
      size="sm"
      variant="light"
      aria-label="举报"
    >
      <TriangleAlert className="size-4" />
    </KunButton>,
    120
  ),
  button(
    'light-sm-text-danger',
    <KunButton
      className="text-danger"
      isIconOnly
      size="sm"
      variant="light"
      aria-label="删除"
    >
      <Trash2 className="size-4" />
    </KunButton>,
    120
  ),
  button(
    'favorite-off',
    <KunButton
      className="min-w-0 px-2"
      color="default"
      isIconOnly
      size="sm"
      variant="bordered"
      aria-label="收藏"
    >
      <Heart fill="none" className="size-4" />
    </KunButton>,
    120
  ),
  button(
    'favorite-on',
    <KunButton
      className="min-w-0 px-2"
      color="danger"
      isIconOnly
      size="sm"
      variant="flat"
      aria-label="取消收藏"
    >
      <Heart fill="#f31260" className="size-4 text-danger-500" />
    </KunButton>,
    120
  ),
  button(
    'bell',
    <KunButton
      className="relative"
      isIconOnly
      variant="light"
      aria-label="我的消息"
    >
      <div>
        <Bell className="size-6 text-default-500" />
      </div>
    </KunButton>,
    120
  ),
  button(
    'editor-toolbar',
    <KunButton
      className="text-default-500 hover:text-default-700 hover:bg-default-200 h-8 w-8 min-w-0 rounded-lg transition-colors"
      isIconOnly
      size="sm"
      variant="light"
      aria-label="粗体"
    >
      <Bold className="size-4" />
    </KunButton>,
    120
  )
]

const withContent: GalleryCase[] = [
  button(
    'primary-start-plus24',
    <KunButton color="primary" startContent={<Plus />}>
      创建会社
    </KunButton>
  ),
  button(
    'primary-flat-start-plus',
    <KunButton
      color="primary"
      startContent={<Plus className="size-4" />}
      variant="flat"
    >
      发布评价
    </KunButton>
  ),
  button(
    'danger-flat-start-trash24',
    <KunButton color="danger" startContent={<Trash2 />} variant="flat">
      删除该会社
    </KunButton>
  ),
  button(
    'flat-start-refresh-mt4',
    <KunButton
      className="mt-4"
      startContent={<RefreshCw className="size-4" />}
      variant="flat"
    >
      重试
    </KunButton>
  ),
  button(
    'secondary-end-mail',
    <KunButton color="secondary" endContent={<Mail className="w-4 h-4" />}>
      向全体用户发送
    </KunButton>,
    240
  ),
  button(
    'primary-end-upload',
    <KunButton color="primary" endContent={<Upload className="size-4" />}>
      提交资源
    </KunButton>
  ),
  button(
    'light-start-users-count',
    <KunButton
      startContent={<Users className="size-4 text-default-400" />}
      variant="light"
    >
      12 <span className="text-default-500">人关注 TA</span>
    </KunButton>
  ),
  button(
    'danger-light-sm-start-x',
    <KunButton
      color="danger"
      size="sm"
      startContent={<X size={16} />}
      variant="light"
    >
      清除全部历史
    </KunButton>
  ),
  button(
    'flat-sm-start-edit',
    <KunButton size="sm" startContent={<Edit2 size={14} />} variant="flat">
      编辑
    </KunButton>
  ),
  button(
    'primary-shadow-sm-download',
    <KunButton
      color="primary"
      size="sm"
      startContent={<Download className="size-4" />}
      variant="shadow"
    >
      下载
    </KunButton>
  ),
  button(
    'primary-flat-sm-star',
    <KunButton
      color="primary"
      size="sm"
      startContent={<Star className="size-4" />}
      variant="flat"
    >
      评分
    </KunButton>
  ),
  button(
    'primary-bordered-icon20',
    <KunButton
      color="primary"
      startContent={<Tag size={20} />}
      variant="bordered"
    >
      编辑标签
    </KunButton>
  ),
  button(
    'primary-light-sm-chevron',
    <KunButton
      color="primary"
      size="sm"
      startContent={<ChevronDown className="size-4" />}
      variant="light"
    >
      展开 3 条回复
    </KunButton>
  ),
  button(
    'light-inline-chevron',
    <KunButton
      className="mt-1 px-2 py-1 text-sm"
      color="primary"
      variant="light"
    >
      <ChevronDown className="mr-1 size-4" />
      展开评论
    </KunButton>
  ),
  button(
    'ghost-sm-like',
    <KunButton className="gap-2" size="sm" variant="ghost">
      <ThumbsUp className="w-4 h-4" />
      12
    </KunButton>
  ),
  button(
    'ghost-sm-liked',
    <KunButton className="gap-2" size="sm" variant="ghost">
      <ThumbsUp className="w-4 h-4 text-danger-500" />
      13
    </KunButton>
  ),
  button(
    'light-like-min-w0',
    <KunButton className="min-w-0 px-2" variant="light">
      <ThumbsUp className="w-4 h-4" />3
    </KunButton>
  ),
  button(
    'flat-sort',
    <KunButton
      className="text-sm shrink-0"
      startContent={<ArrowUpAZ className="size-4" />}
      variant="flat"
    >
      升序
    </KunButton>
  ),
  button(
    'flat-radius-lg-content2',
    <KunButton
      className="transition-colors bg-content2/50 hover:bg-content2"
      radius="lg"
      startContent={<ArrowDownAZ className="size-4" />}
      variant="flat"
    >
      降序
    </KunButton>
  ),
  button(
    'filter-toggle-on',
    <KunButton
      className="sm:w-auto text-sm"
      color="primary"
      endContent={<ChevronUp className="size-4" />}
      variant="solid"
    >
      高级筛选
    </KunButton>
  ),
  button(
    'filter-toggle-off',
    <KunButton
      className="sm:w-auto text-sm"
      color="default"
      endContent={<ChevronDown className="size-4" />}
      variant="flat"
    >
      高级筛选
    </KunButton>
  )
]

const layout: GalleryCase[] = [
  button(
    'full-primary',
    <KunButton color="primary" fullWidth>
      同意授权
    </KunButton>,
    320
  ),
  button(
    'full-bordered',
    <KunButton fullWidth variant="bordered">
      取消
    </KunButton>,
    320
  ),
  button(
    'full-primary-flat-pencil',
    <KunButton
      color="primary"
      fullWidth
      startContent={<Pencil className="size-4" />}
      variant="flat"
    >
      编辑信息
    </KunButton>,
    320
  ),
  button(
    'full-primary-solid-shield',
    <KunButton
      color="primary"
      fullWidth
      startContent={<Shield className="size-4" />}
      variant="solid"
    >
      管理面板
    </KunButton>,
    320
  ),
  button(
    'full-default-flat-chat',
    <KunButton
      color="default"
      fullWidth
      startContent={<MessageSquare className="size-4" />}
      variant="flat"
    >
      私聊
    </KunButton>,
    320
  ),
  button(
    'full-folder-with-chip',
    <KunButton
      className="justify-between"
      fullWidth
      startContent={<Folder className="w-4 h-4" />}
      variant="bordered"
    >
      <span>默认收藏夹</span>
      <Chip size="sm" variant="flat">
        12
      </Chip>
    </KunButton>,
    320
  ),
  button(
    'w-full-mb4-bordered',
    <KunButton className="w-full mb-4" color="primary" variant="bordered">
      注册
    </KunButton>,
    320
  ),
  button(
    'w-full-lg-icon',
    <KunButton
      className="w-full"
      color="primary"
      size="lg"
      startContent={<BadgeCheck className="size-5" />}
    >
      申请成为创作者
    </KunButton>,
    320
  ),
  button(
    'flex-1-lg-pair',
    <div className="flex gap-3">
      <KunButton
        className="flex-1"
        color="primary"
        size="lg"
        startContent={<Sparkles className="size-4" />}
        variant="shadow"
      >
        开始浏览
      </KunButton>
      <KunButton
        className="flex-1"
        size="lg"
        startContent={<Home className="size-4" />}
        variant="bordered"
      >
        返回首页
      </KunButton>
    </div>,
    320
  ),
  button(
    'section-tile',
    <KunButton
      className="flex h-24 w-40 flex-col gap-2"
      size="lg"
      variant="bordered"
    >
      <Gamepad2 className="size-6" />
      Galgame 资源
    </KunButton>,
    220
  ),
  button(
    'settings-save',
    <KunButton
      className="w-full sm:ml-auto sm:w-auto"
      color="primary"
      variant="solid"
    >
      保存
    </KunButton>,
    320
  ),
  button(
    'settings-clear-danger',
    <KunButton
      className="w-full sm:ml-auto sm:w-auto"
      color="danger"
      variant="solid"
    >
      清除
    </KunButton>,
    320
  ),
  button(
    'as-span-file',
    <KunButton
      as="span"
      className="cursor-pointer"
      color="primary"
      variant="flat"
    >
      选择文件
    </KunButton>
  ),
  button(
    'shadow-on-image',
    // 封面上的「更改图片」: 底下垫一块固定的渐变, 看得出 backdrop-blur 与半透明底色
    <div
      className="relative overflow-hidden rounded-lg"
      style={{
        height: '7rem',
        backgroundImage: 'linear-gradient(135deg, #f9a8d4, #93c5fd)'
      }}
    >
      <KunButton
        className="absolute z-10 bottom-3 left-3 backdrop-blur-sm bg-background/40"
        color="default"
        size="sm"
        variant="shadow"
      >
        更改图片
      </KunButton>
    </div>,
    320
  ),
  button(
    'captcha',
    // 人机验证按钮的外观 (components/kun/auth/CaptchaModal.tsx), 左侧的进度环换成一个静态圆圈
    <KunButton
      variant="bordered"
      radius="lg"
      disableRipple
      className="h-[58px] w-[260px] justify-start gap-[15px] border border-default-200 px-3.5 text-[15px] font-medium bg-content1 data-[hover=true]:!opacity-100 data-[hover=true]:brightness-[.98] [transition:scale_0.2s,filter_0.2s]!"
      startContent={
        <span className="flex size-[25px] shrink-0 items-center justify-center">
          <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
            <circle
              cx="12"
              cy="12"
              r="10"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              opacity="0.35"
            />
          </svg>
        </span>
      }
    >
      我是真人
    </KunButton>,
    320
  )
]

const disabled: GalleryCase[] = [
  ['primary', 'solid', '保存'],
  ['default', 'light', '取消'],
  ['default', 'flat', '全选当前页'],
  ['danger', 'flat', '批量删除'],
  ['warning', 'flat', '驳回举报']
].map(([color, variant, label]) => ({
  id: `${color}-${variant}`,
  width: 160,
  states: ['hover'] as const,
  node: (
    <KunButton
      color={color as Color}
      variant={variant as Variant}
      isDisabled
      onPress={noop}
    >
      {label}
    </KunButton>
  )
}))

disabled.push({
  id: 'primary-light-icon',
  width: 120,
  states: ['hover'],
  node: (
    <KunButton
      color="primary"
      isIconOnly
      variant="light"
      isDisabled
      aria-label="上一页"
    >
      <ChevronLeft className="w-4 h-4" />
    </KunButton>
  )
})

// 在途: spinner 在截图前被定格在第 0 帧 (shoot.mjs), 按钮仍可聚焦, 所以截 focus
const PENDING_STATES = ['hover', 'focus'] as const
const pending: GalleryCase[] = [
  {
    id: 'primary-md',
    node: (
      <KunButton color="primary" isPending>
        同意
      </KunButton>
    )
  },
  {
    id: 'primary-sm',
    node: (
      <KunButton color="primary" size="sm" isPending>
        获取数据
      </KunButton>
    )
  },
  {
    id: 'primary-lg',
    node: (
      <KunButton color="primary" size="lg" isPending>
        申请成为创作者
      </KunButton>
    )
  },
  {
    id: 'danger-md',
    node: (
      <KunButton color="danger" isPending>
        拒绝并删除
      </KunButton>
    )
  },
  {
    id: 'primary-flat-sm',
    node: (
      <KunButton color="primary" size="sm" variant="flat" isPending>
        继续发送
      </KunButton>
    )
  },
  {
    id: 'default-flat-sm',
    node: (
      <KunButton size="sm" variant="flat" isPending>
        重试
      </KunButton>
    )
  },
  {
    id: 'secondary-sm',
    node: (
      <KunButton color="secondary" size="sm" isPending>
        检查重复
      </KunButton>
    )
  },
  {
    id: 'icon-primary-light',
    node: (
      <KunButton
        color="primary"
        isIconOnly
        variant="light"
        isPending
        aria-label="下一页"
      >
        <ChevronRight className="w-4 h-4" />
      </KunButton>
    )
  },
  {
    id: 'icon-default-flat',
    node: (
      <KunButton isIconOnly variant="flat" isPending aria-label="刷新">
        <RefreshCw className="size-4" />
      </KunButton>
    )
  },
  {
    id: 'spinner-null-sm-light',
    node: (
      <KunButton isPending size="sm" spinner={null} variant="light">
        发送中...
      </KunButton>
    )
  },
  {
    id: 'pending-and-disabled',
    // 同时禁用: 落成原生 disabled, 不可聚焦, 只截悬停
    states: ['hover'] as const,
    node: (
      <KunButton color="primary" isDisabled isPending>
        保存
      </KunButton>
    )
  },
  {
    id: 'full-start-danger-flat',
    width: 320,
    node: (
      <KunButton
        color="danger"
        fullWidth
        isPending
        startContent={<Trash2 className="size-4" />}
        variant="flat"
      >
        清理已读信息
      </KunButton>
    )
  },
  {
    id: 'lg-shadow',
    node: (
      <KunButton color="primary" isPending size="lg" variant="shadow">
        取消邮件订阅
      </KunButton>
    )
  }
].map((item) => ({ width: 200, states: PENDING_STATES, ...item }))

const longLabel: GalleryCase[] = [
  button(
    'primary-in-narrow',
    <div style={{ width: 160 }}>
      <KunButton color="primary">一个很长很长的按钮文字会怎样显示</KunButton>
    </div>,
    200
  ),
  button(
    'full-light-long',
    <KunButton fullWidth variant="light">
      使用身份验证器应用生成的六位验证码登录
    </KunButton>,
    240
  )
]

const rows: GalleryCase[] = [
  button(
    'footer-light-primary',
    <div className="flex justify-end gap-2">
      <KunButton variant="light">取消</KunButton>
      <KunButton color="primary">确定</KunButton>
    </div>,
    320
  ),
  button(
    'footer-danger-light-primary',
    <div className="flex justify-end gap-2">
      <KunButton color="danger" variant="light">
        关闭
      </KunButton>
      <KunButton color="primary">确定</KunButton>
    </div>,
    320
  ),
  button(
    'footer-three',
    <div className="flex gap-2">
      <KunButton className="mr-auto" color="warning" variant="flat">
        关闭两步验证
      </KunButton>
      <KunButton color="danger" variant="light">
        取消
      </KunButton>
      <KunButton color="primary">保存</KunButton>
    </div>,
    360
  ),
  button(
    'pagination',
    <div className="flex items-center gap-2">
      <KunButton color="primary" isIconOnly variant="light" aria-label="上一页">
        <ChevronLeft className="w-4 h-4" />
      </KunButton>
      <KunButton variant="bordered">1 / 12</KunButton>
      <KunButton color="primary" isIconOnly variant="light" aria-label="下一页">
        <ChevronRight className="w-4 h-4" />
      </KunButton>
    </div>,
    260
  ),
  button(
    'batch',
    <div className="flex flex-wrap gap-2">
      <KunButton variant="flat">全选当前页</KunButton>
      <KunButton variant="light">清空选择</KunButton>
      <KunButton color="danger">批量删除</KunButton>
    </div>,
    360
  ),
  button(
    'lossy-notice',
    <div className="flex gap-2">
      <KunButton color="primary" size="sm" variant="flat">
        去代码编辑修改
      </KunButton>
      <KunButton color="warning" size="sm" variant="flat">
        接受改写并编辑
      </KunButton>
    </div>,
    320
  ),
  button(
    'moderation',
    <div className="flex flex-wrap gap-2">
      <KunButton color="success" size="sm" variant="flat">
        改判通过
      </KunButton>
      <KunButton color="danger" size="sm" variant="flat">
        改判拒绝
      </KunButton>
      <KunButton color="warning" size="sm" variant="flat">
        重试
      </KunButton>
    </div>,
    320
  )
]

const linkButtons: GalleryCase[] = [
  button(
    'primary-flat-sm',
    <KunLinkButton href="/" color="primary" size="sm" variant="flat">
      前往游戏
    </KunLinkButton>
  ),
  button(
    'ml-auto-external',
    <div className="flex">
      <KunLinkButton
        href="/"
        className="ml-auto"
        color="primary"
        size="sm"
        startContent={<ExternalLink className="size-4" />}
        variant="flat"
      >
        查看内容
      </KunLinkButton>
    </div>,
    320
  ),
  button(
    'primary-light-end',
    <KunLinkButton
      href="/"
      color="primary"
      endContent={<ChevronRight className="size-4" />}
      variant="light"
    >
      查看更多
    </KunLinkButton>
  ),
  button(
    'w-full-lg-login',
    <KunLinkButton
      href="/"
      className="w-full"
      color="primary"
      size="lg"
      startContent={<LogIn className="size-5" />}
    >
      登录后申请
    </KunLinkButton>,
    320
  ),
  button(
    'primary-solid',
    <KunLinkButton href="/" color="primary">
      返回主页
    </KunLinkButton>
  ),
  button(
    'primary-flat',
    <KunLinkButton href="/" color="primary" variant="flat">
      登录
    </KunLinkButton>
  ),
  button(
    'secondary-flat-icon',
    <KunLinkButton
      href="/"
      color="secondary"
      isIconOnly
      variant="flat"
      aria-label="Discord"
    >
      <MessageSquare className="size-5" />
    </KunLinkButton>,
    120
  ),
  button(
    'light-sm-icon',
    <KunLinkButton
      href="/"
      isIconOnly
      size="sm"
      variant="light"
      aria-label="返回"
    >
      <ArrowLeft className="size-4" />
    </KunLinkButton>,
    120
  ),
  button(
    'doc-prev',
    <KunLinkButton
      href="/"
      variant="flat"
      startContent={<ChevronLeft className="size-4 shrink-0" />}
      className="h-auto min-h-16 justify-start rounded-2xl px-4 py-3"
    >
      <span className="min-w-0 text-left">
        <span className="block text-xs text-default-500">上一篇</span>
        <span className="mt-1 block font-medium line-clamp-2">
          如何发布 Galgame 资源
        </span>
      </span>
    </KunLinkButton>,
    320
  ),
  button(
    'doc-next',
    <KunLinkButton
      href="/"
      variant="flat"
      color="primary"
      endContent={<ChevronRight className="size-4 shrink-0" />}
      className="h-auto min-h-16 justify-end rounded-2xl px-4 py-3"
    >
      <span className="min-w-0 text-right">
        <span className="block text-xs text-default-500">下一篇</span>
        <span className="mt-1 block font-medium line-clamp-2">
          萌萌点的获取与使用规则说明
        </span>
      </span>
    </KunLinkButton>,
    320
  ),
  button(
    'nav-active',
    <KunLinkButton
      href="/"
      className="justify-start w-full"
      color="primary"
      startContent={<Bell className="size-4 shrink-0" />}
      variant="solid"
    >
      <span>消息</span>
    </KunLinkButton>,
    240
  ),
  button(
    'nav-idle',
    <KunLinkButton
      href="/"
      className="justify-start w-full"
      color="default"
      startContent={<MessageSquare className="size-4 shrink-0" />}
      variant="light"
    >
      <span>私聊</span>
    </KunLinkButton>,
    240
  ),
  button(
    'nav-sm-active',
    <KunLinkButton
      href="/"
      className="justify-start w-full"
      color="secondary"
      size="sm"
      startContent={<Heart className="size-3.5 shrink-0" />}
      variant="flat"
    >
      点赞
    </KunLinkButton>,
    240
  ),
  button(
    'nav-sm-idle',
    <KunLinkButton
      href="/"
      className="justify-start w-full"
      color="default"
      size="sm"
      startContent={<Star className="size-3.5 shrink-0" />}
      variant="light"
    >
      评价
    </KunLinkButton>,
    240
  )
]

const GROUPS: readonly GalleryGroup[] = [
  {
    key: 'matrix',
    title: 'KunButton 颜色 × 变体 (md, 实际用到的组合)',
    cases: matrix
  },
  { key: 'size', title: 'KunButton 尺寸 sm / lg', cases: sizes },
  { key: 'icon', title: 'KunButton isIconOnly', cases: iconOnly },
  {
    key: 'content',
    title: 'KunButton startContent / endContent / 自定义内容',
    cases: withContent
  },
  {
    key: 'layout',
    title: 'KunButton fullWidth / radius / className 覆盖',
    cases: layout
  },
  { key: 'disabled', title: 'KunButton isDisabled', cases: disabled },
  { key: 'pending', title: 'KunButton isPending', cases: pending },
  { key: 'long', title: 'KunButton 长文字', cases: longLabel },
  { key: 'row', title: 'KunButton 按钮行', cases: rows },
  { key: 'link', title: 'KunLinkButton', cases: linkButtons }
]

export const ButtonFamily = () => (
  <GalleryCells family="button" groups={GROUPS} />
)
