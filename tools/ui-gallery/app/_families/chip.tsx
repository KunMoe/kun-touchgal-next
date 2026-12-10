'use client'

import {
  CheckCircle2,
  CircleSlash,
  Cloud,
  Copy,
  Database,
  Heart,
  House,
  Key,
  ShieldCheck,
  Star,
  Tag,
  ThumbsUp
} from 'lucide-react'
import { Chip } from '~/components/ui/Chip'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { ComponentProps } from 'react'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

const noop = () => {}

type Color = NonNullable<ComponentProps<typeof Chip>['color']>

const FLAT_COLORS: readonly Color[] = [
  'default',
  'primary',
  'secondary',
  'success',
  'warning',
  'danger'
]

const LABEL: Record<Color, string> = {
  default: '仅展示首次资源',
  primary: '管理员',
  secondary: '游玩中',
  success: '已处理',
  warning: '待审核',
  danger: '已封禁'
}

const flat: GalleryCase[] = FLAT_COLORS.flatMap((color) =>
  (['sm', 'md'] as const).map((size) => ({
    id: `${color}-${size}`,
    width: 200,
    node: (
      <Chip color={color} size={size} variant="flat">
        {LABEL[color]}
      </Chip>
    )
  }))
)

const variants: GalleryCase[] = [
  {
    id: 'light-default-sm',
    node: (
      <Chip size="sm" variant="light">
        3 天前
      </Chip>
    )
  },
  {
    id: 'solid-default-md',
    node: <Chip>这个 Galgame 本体暂未添加所属会社信息</Chip>,
    width: 360
  },
  {
    id: 'solid-primary-lg',
    node: (
      <Chip color="primary" size="lg">
        128 个 Galgame
      </Chip>
    )
  },
  {
    id: 'solid-danger-sm',
    node: (
      <Chip color="danger" size="sm" variant="solid">
        99+
      </Chip>
    )
  },
  {
    id: 'solid-default-sm',
    node: (
      <Chip color="default" size="sm">
        系统
      </Chip>
    )
  },
  {
    id: 'shadow-primary-lg',
    padding: 28,
    node: (
      <Chip color="primary" size="lg" variant="shadow">
        TouchGal
      </Chip>
    )
  }
].map((item) => ({ width: 220, ...item }))

const withContent: GalleryCase[] = [
  {
    id: 'success-check',
    node: (
      <Chip
        color="success"
        variant="flat"
        startContent={<CheckCircle2 className="size-4" />}
      >
        已达到申请条件
      </Chip>
    )
  },
  {
    id: 'warning-slash',
    node: (
      <Chip
        color="warning"
        variant="flat"
        startContent={<CircleSlash className="size-4" />}
      >
        请继续努力哦
      </Chip>
    )
  },
  {
    id: 'primary-sm-shield',
    node: (
      <Chip
        color="primary"
        size="sm"
        startContent={<ShieldCheck className="size-3.5" />}
        variant="flat"
      >
        当前设备
      </Chip>
    )
  },
  {
    id: 'default-sm-database',
    node: (
      <Chip
        size="sm"
        startContent={<Database className="size-3" />}
        variant="flat"
      >
        1.25 GB
      </Chip>
    )
  },
  {
    id: 'secondary-sm-cloud',
    node: (
      <Chip
        color="secondary"
        size="sm"
        startContent={<Cloud className="size-3" />}
        variant="flat"
      >
        对象存储
      </Chip>
    )
  },
  {
    id: 'default-key-w4',
    node: (
      <Chip
        color="default"
        startContent={<Key className="w-4 h-4" />}
        variant="flat"
      >
        关键词
      </Chip>
    )
  },
  {
    id: 'secondary-tag-w4',
    node: (
      <Chip
        color="secondary"
        startContent={<Tag className="w-4 h-4" />}
        variant="flat"
      >
        标签
      </Chip>
    )
  },
  {
    id: 'warning-house-w4',
    node: (
      <Chip
        color="warning"
        startContent={<House className="w-4 h-4" />}
        variant="flat"
      >
        会社
      </Chip>
    )
  },
  {
    id: 'score-gap1-star',
    node: (
      <Chip
        className="gap-1"
        color="success"
        startContent={<Star className="size-4" fill="currentColor" />}
        variant="flat"
      >
        8 /10
      </Chip>
    )
  },
  {
    id: 'light-sm-heart-muted',
    node: (
      <Chip
        className="gap-2 text-default-500"
        size="sm"
        startContent={<Heart className="size-4" />}
        variant="light"
      >
        12
      </Chip>
    )
  },
  {
    id: 'light-sm-thumb-muted',
    node: (
      <Chip
        className="gap-2 text-default-500"
        size="sm"
        startContent={<ThumbsUp className="size-4" />}
        variant="light"
      >
        3
      </Chip>
    )
  }
].map((item) => ({ width: 220, ...item }))

// onClose 的关闭按钮可聚焦, 截 hover / press / focus
const closable: GalleryCase[] = [
  {
    id: 'default-flat',
    node: (
      <Chip onClose={noop} variant="flat">
        纯爱
      </Chip>
    )
  },
  {
    id: 'danger-flat',
    node: (
      <Chip color="danger" onClose={noop} variant="flat">
        NTR
      </Chip>
    )
  },
  {
    id: 'secondary-flat',
    node: (
      <Chip color="secondary" onClose={noop} variant="flat">
        example.com
      </Chip>
    )
  },
  {
    id: 'sm-with-source',
    node: (
      <Chip onClose={noop} size="sm" variant="flat">
        Key
        <span className="ml-1 text-default-400">(VNDB)</span>
      </Chip>
    )
  },
  {
    id: 'sm-color-source',
    node: (
      <Chip color="secondary" onClose={noop} size="sm" variant="flat">
        校园
        <span className="ml-1 opacity-60">(Bangumi)</span>
      </Chip>
    )
  },
  {
    id: 'h8-alias',
    node: (
      <Chip className="h-8" onClose={noop} variant="flat">
        星之梦
      </Chip>
    )
  },
  {
    id: 'danger-disabled',
    node: (
      <Chip color="danger" isDisabled onClose={noop} variant="flat">
        恐怖
      </Chip>
    )
  },
  {
    id: 'keyword-classnames',
    node: (
      <Chip
        classNames={{
          content:
            'cursor-pointer opacity-70 transition-opacity hover:opacity-100'
        }}
        color="default"
        onClose={noop}
        variant="flat"
      >
        关键词: 夏天
      </Chip>
    )
  }
].map((item) => ({ width: 220, states: BUTTON_STATES, ...item }))

const overrides: GalleryCase[] = [
  {
    id: 'w-fit-in-column',
    node: (
      <div className="flex flex-col gap-2">
        <Chip color="primary" variant="flat" className="w-fit">
          24 篇文档
        </Chip>
      </div>
    )
  },
  {
    id: 'backup-code',
    node: (
      <Chip className="p-2 mx-auto font-mono text-center" variant="flat">
        8F3K-2Q9D
      </Chip>
    )
  },
  {
    id: 'bg-white-85-on-image',
    node: (
      <div
        className="rounded-lg p-4"
        style={{ backgroundImage: 'linear-gradient(135deg, #a5b4fc, #f0abfc)' }}
      >
        <Chip className="bg-white/85" color="primary" variant="flat">
          帮助文档
        </Chip>
      </div>
    )
  },
  {
    id: 'h5-px1-5-row',
    width: 260,
    node: (
      <div className="flex flex-wrap items-center gap-1">
        <Chip className="h-5 px-1.5" color="primary" size="sm" variant="flat">
          推荐
        </Chip>
        <Chip className="h-5 px-1.5" color="secondary" size="sm" variant="flat">
          已通关
        </Chip>
        <Chip className="h-5 px-1.5" color="warning" size="sm" variant="flat">
          待审核
        </Chip>
      </div>
    )
  },
  {
    id: 'drag-overlay',
    padding: 24,
    node: (
      <Chip className="h-8 opacity-90 shadow-lg" variant="flat">
        星之梦
      </Chip>
    )
  },
  {
    id: 'long-in-narrow',
    node: (
      <div style={{ width: 140 }}>
        <Chip variant="flat">一个非常非常长的标签名称会怎样显示</Chip>
      </div>
    )
  }
].map((item) => ({ width: 220, ...item }))

const asButton: GalleryCase[] = [
  {
    id: 'copy-code',
    width: 220,
    states: BUTTON_STATES,
    node: (
      <Chip
        as="button"
        className="cursor-pointer"
        color="primary"
        size="sm"
        startContent={<Copy className="size-3" />}
        variant="flat"
      >
        提取码 <span className="font-mono">kun1</span>
      </Chip>
    )
  }
]

const GROUPS: readonly GalleryGroup[] = [
  { key: 'flat', title: 'flat × 颜色 × sm / md', cases: flat },
  { key: 'variant', title: 'light / solid / shadow', cases: variants },
  { key: 'content', title: 'startContent 与自定义类名', cases: withContent },
  { key: 'close', title: 'onClose (可删除)', cases: closable },
  { key: 'class', title: 'className 覆盖与容器', cases: overrides },
  { key: 'button', title: 'as="button"', cases: asButton }
]

export const ChipFamily = () => <GalleryCells family="chip" groups={GROUPS} />
