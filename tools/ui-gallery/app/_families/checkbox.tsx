'use client'

import { Checkbox, CheckboxGroup } from '~/components/ui/Checkbox'
import { Chip } from '~/components/ui/Chip'
import { Link } from '~/components/ui/Link'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup, GalleryState } from '../_gallery/Cells'

// 禁用的复选框进不了焦点、按不下去, 只拍悬停
const DISABLED_STATES: readonly GalleryState[] = ['hover']

// 调用点都是受控的 (isSelected / value + onValueChange), 格子照写, 回调是空函数: 截图时按下松开也不会
// 改状态。只有换封面里那个禁用的 (components/patch/header/EditBanner.tsx) 调用点本来就只写了 isDisabled
const noop = () => {}

// 后台列表卡片上的多选框 (components/admin/*/Card.tsx、ReportCard.tsx): 只有 aria-label。
// 评论与评价卡片上的那个绝对定位在卡片左下角, 这里垫一个同样相对定位的盒子
const selection: GalleryCase[] = [
  {
    id: 'aria-off',
    node: (
      <Checkbox
        aria-label="选择审核任务 1"
        isSelected={false}
        onValueChange={noop}
      />
    )
  },
  {
    id: 'aria-on',
    node: <Checkbox aria-label="选择举报 1" isSelected onValueChange={noop} />
  },
  {
    id: 'aria-disabled',
    states: DISABLED_STATES,
    node: (
      <Checkbox
        aria-label="选择审核任务 1"
        isDisabled
        isSelected={false}
        onValueChange={noop}
      />
    )
  },
  {
    id: 'aria-disabled-on',
    states: DISABLED_STATES,
    node: (
      <Checkbox
        aria-label="选择举报 1"
        isDisabled
        isSelected
        onValueChange={noop}
      />
    )
  },
  {
    id: 'aria-absolute-left-bottom-on',
    node: (
      <div className="relative" style={{ height: 48 }}>
        <Checkbox
          aria-label="选择评论 1"
          className="absolute left-0 bottom-0"
          isSelected
          onValueChange={noop}
        />
      </div>
    )
  }
].map((item) => ({ width: 120, states: BUTTON_STATES, ...item }))

const labelled: GalleryCase[] = [
  {
    id: 'search-introduction-off',
    node: (
      <Checkbox isSelected={false} onValueChange={noop}>
        包含简介
      </Checkbox>
    )
  },
  {
    id: 'search-alias-on',
    node: (
      <Checkbox isSelected onValueChange={noop}>
        包含别名
      </Checkbox>
    )
  },
  {
    id: 'public-folder-on',
    node: (
      <Checkbox isSelected onValueChange={noop}>
        公开收藏夹
      </Checkbox>
    )
  },
  {
    id: 'register-agree-link',
    width: 300,
    node: (
      <div>
        <Checkbox isSelected={false} onValueChange={noop}>
          <span>我同意</span>
        </Checkbox>
        <Link className="ml-1" href="/doc/notice/privacy">
          TouchGal 用户协议
        </Link>
      </div>
    )
  },
  {
    id: 'long-text-off',
    width: 340,
    node: (
      <Checkbox isSelected={false} onValueChange={noop}>
        立即删除旧图片 (撤下违规图片时勾选, 否则旧图片保留 24 小时)
      </Checkbox>
    )
  },
  {
    id: 'long-text-disabled',
    width: 340,
    states: DISABLED_STATES,
    node: (
      <Checkbox isDisabled>
        立即删除旧图片 (撤下违规图片时勾选, 否则旧图片保留 24 小时)
      </Checkbox>
    )
  },
  {
    // components/patch/introduction/term/PatchTermEditor.tsx 的一行
    id: 'term-row-chip-on',
    width: 300,
    node: (
      <div className="flex items-start gap-2 p-2 rounded-lg hover:bg-default-100">
        <Checkbox isSelected onValueChange={noop}>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">纯爱</span>
              <Chip size="sm" variant="flat">
                1024 个作品
              </Chip>
            </div>
          </div>
        </Checkbox>
      </div>
    )
  }
].map((item) => ({ width: 220, states: BUTTON_STATES, ...item }))

// components/admin/oidc/Container.tsx 的 Scope 选择: openid 恒选且禁用
const group: GalleryCase[] = [
  {
    id: 'scopes-horizontal',
    width: 360,
    node: (
      <CheckboxGroup
        label="允许的 Scope"
        onValueChange={noop}
        orientation="horizontal"
        value={['openid', 'profile', 'email']}
      >
        <Checkbox isDisabled value="openid">
          openid
        </Checkbox>
        <Checkbox value="profile">profile</Checkbox>
        <Checkbox value="email">email</Checkbox>
        <Checkbox value="offline_access">offline_access</Checkbox>
      </CheckboxGroup>
    )
  }
].map((item) => ({ states: BUTTON_STATES, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'selection', title: '列表多选 (只有 aria-label)', cases: selection },
  { key: 'labelled', title: '带文字', cases: labelled },
  { key: 'group', title: 'CheckboxGroup', cases: group }
]

export const CheckboxFamily = () => (
  <GalleryCells family="checkbox" groups={GROUPS} />
)
