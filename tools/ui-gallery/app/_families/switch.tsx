'use client'

import {
  Ban,
  ExternalLink,
  EyeOff,
  FlaskConical,
  ShieldCheck
} from 'lucide-react'
import { Switch } from '~/components/ui/Switch'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup, GalleryState } from '../_gallery/Cells'

// 禁用的开关进不了焦点、按不下去, 只拍悬停
const DISABLED_STATES: readonly GalleryState[] = ['hover']

// 调用点都是受控的 (isSelected + onValueChange), 格子照写, 回调是空函数: 截图时按下松开也不会改状态
const noop = () => {}

// 设置页的三个开关 (components/settings/user/*): 大号、主色、只有 aria-label
const settings: GalleryCase[] = [
  {
    id: 'lg-primary-aria-off',
    node: (
      <Switch
        aria-label="允许接收私信"
        color="primary"
        isSelected={false}
        onValueChange={noop}
        size="lg"
      />
    )
  },
  {
    id: 'lg-primary-aria-on',
    node: (
      <Switch
        aria-label="开启邮件通知"
        color="primary"
        isSelected
        onValueChange={noop}
        size="lg"
      />
    )
  },
  {
    id: 'lg-primary-aria-disabled-off',
    states: DISABLED_STATES,
    node: (
      <Switch
        aria-label="启用两步验证"
        color="primary"
        isDisabled
        isSelected={false}
        onValueChange={noop}
        size="lg"
      />
    )
  },
  {
    id: 'lg-primary-aria-disabled-on',
    states: DISABLED_STATES,
    node: (
      <Switch
        aria-label="启用两步验证"
        color="primary"
        isDisabled
        isSelected
        onValueChange={noop}
        size="lg"
      />
    )
  }
].map((item) => ({ width: 120, states: BUTTON_STATES, ...item }))

// 后台设置 (components/admin/setting/*): 大号、轨道里带图标。aria-label 是新实现的调用点补上的 (开关必须有可访问名),
// v2 的调用点没有; 它只落在 input 上, 不影响 v2 的渲染
const admin: GalleryCase[] = [
  {
    id: 'lg-danger-start-ban-off',
    node: (
      <Switch
        aria-label="禁止注册"
        color="danger"
        isSelected={false}
        onValueChange={noop}
        size="lg"
        startContent={<Ban className="w-4 h-4" />}
      />
    )
  },
  {
    id: 'lg-danger-start-ban-on',
    node: (
      <Switch
        aria-label="禁止注册"
        color="danger"
        isSelected
        onValueChange={noop}
        size="lg"
        startContent={<Ban className="w-4 h-4" />}
      />
    )
  },
  {
    id: 'lg-primary-start-shield-on',
    node: (
      <Switch
        aria-label="AI 内容审核"
        color="primary"
        isSelected
        onValueChange={noop}
        size="lg"
        startContent={<ShieldCheck className="w-4 h-4" />}
      />
    )
  },
  {
    id: 'lg-primary-start-shield-disabled-on',
    states: DISABLED_STATES,
    node: (
      <Switch
        aria-label="AI 内容审核"
        color="primary"
        isDisabled
        isSelected
        onValueChange={noop}
        size="lg"
        startContent={<ShieldCheck className="w-4 h-4" />}
      />
    )
  },
  {
    id: 'lg-warning-start-flask-on',
    node: (
      <Switch
        aria-label="灰度模式 (Dry Run)"
        color="warning"
        isSelected
        onValueChange={noop}
        size="lg"
        startContent={<FlaskConical className="w-4 h-4" />}
      />
    )
  },
  {
    id: 'lg-primary-start-external-off',
    node: (
      <Switch
        aria-label="外链重定向"
        color="primary"
        isSelected={false}
        onValueChange={noop}
        size="lg"
        startContent={<ExternalLink className="w-4 h-4" />}
      />
    )
  }
].map((item) => ({ width: 120, states: BUTTON_STATES, ...item }))

// 带文字的开关: 内容分级 (components/edit/*/ContentLimit.tsx, 照抄调用点同时写了 defaultSelected)、
// OIDC 客户端、评价筛选、剧透评论
const labelled: GalleryCase[] = [
  {
    id: 'lg-danger-nsfw-on',
    node: (
      <Switch
        color="danger"
        defaultSelected
        isSelected
        onValueChange={noop}
        size="lg"
      >
        NSFW
      </Switch>
    )
  },
  {
    id: 'lg-danger-sfw-off',
    node: (
      <Switch
        color="danger"
        defaultSelected
        isSelected={false}
        onValueChange={noop}
        size="lg"
      >
        SFW
      </Switch>
    )
  },
  {
    id: 'md-first-party-off',
    node: (
      <Switch isSelected={false} onValueChange={noop}>
        可信第一方
      </Switch>
    )
  },
  {
    id: 'md-disabled-label-on',
    node: (
      <Switch isSelected onValueChange={noop}>
        禁用
      </Switch>
    )
  },
  {
    id: 'sm-hide-no-summary-on',
    node: (
      <Switch isSelected onValueChange={noop} size="sm">
        隐藏无短评评价
      </Switch>
    )
  },
  {
    id: 'sm-warning-spoiler-off',
    node: (
      <Switch
        color="warning"
        isSelected={false}
        onValueChange={noop}
        size="sm"
        thumbIcon={<EyeOff className="size-3" />}
      >
        <span className="text-sm text-default-600">剧透评论</span>
      </Switch>
    )
  },
  {
    id: 'sm-warning-spoiler-on',
    node: (
      <Switch
        color="warning"
        isSelected
        onValueChange={noop}
        size="sm"
        thumbIcon={<EyeOff className="size-3" />}
      >
        <span className="text-sm text-default-600">剧透评论</span>
      </Switch>
    )
  }
].map((item) => ({ width: 220, states: BUTTON_STATES, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'settings', title: '设置页 (只有 aria-label)', cases: settings },
  { key: 'admin', title: '后台设置 (轨道里带图标)', cases: admin },
  { key: 'labelled', title: '带文字', cases: labelled }
]

export const SwitchFamily = () => (
  <GalleryCells family="switch" groups={GROUPS} />
)
