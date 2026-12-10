'use client'

import { Calendar, Filter } from 'lucide-react'
import { KunMultiSelect, KunSelect } from '~/components/ui/Select'
import { GalleryCells } from '../_gallery/Cells'
import type { KunSelectOption } from '~/components/ui/Select'
import type { GalleryCase, GalleryGroup, GalleryState } from '../_gallery/Cells'

// 下拉在按下时就展开 (react-aria 的 onPressStart), press 态等于 open 态而且截不到按下的样子,
// 所以不截 press, 展开的样子由 open (键盘展开) 截
const SELECT_STATES: readonly GalleryState[] = ['hover', 'focus', 'open']
const DISABLED_STATES: readonly GalleryState[] = ['hover']

const noop = () => {}

const PAGE_SIZE: readonly KunSelectOption<number>[] = [
  { value: 30, label: '30' },
  { value: 50, label: '50' },
  { value: 100, label: '100' },
  { value: 500, label: '500' }
]

const SEARCH_TYPE: readonly KunSelectOption<string>[] = [
  { value: 'content', label: '评论内容' },
  { value: 'user', label: '用户名' },
  { value: 'patch', label: 'Galgame 名' }
]

const RECOMMEND: readonly KunSelectOption<string>[] = [
  { value: 'strong_yes', label: '强烈推荐' },
  { value: 'yes', label: '推荐' },
  { value: 'neutral', label: '中立' },
  { value: 'no', label: '不推荐' }
]

const STORAGE: readonly KunSelectOption<string>[] = [
  { value: 's3', label: '对象存储 (< 100MB, 创作者可用)', isDisabled: true },
  { value: 'user', label: '自定义链接 (> 100MB)' }
]

const AUTH_METHODS: readonly KunSelectOption<string>[] = [
  {
    value: 'client_secret_basic',
    label: 'client_secret_basic',
    description: '密钥放在 Authorization 头里'
  },
  {
    value: 'none',
    label: 'none',
    description: '公开客户端, 必须用 PKCE'
  }
]

const TYPE_FILTER: readonly KunSelectOption<string>[] = [
  { value: 'all', label: '全部类型' },
  { value: 'pc', label: 'PC 游戏' },
  { value: 'chinese', label: '汉化资源' },
  { value: 'mobile', label: '手机游戏' }
]

const YEARS: readonly KunSelectOption<string>[] = [
  { value: 'all', label: '全部年份', className: 'text-default-700' },
  {
    value: 'future',
    label: '未发售',
    className: 'text-default-700',
    isDisabled: true
  },
  { value: '2026', label: '2026', className: 'text-default-700' },
  { value: '2025', label: '2025', className: 'text-default-700' },
  { value: '2024', label: '2024', className: 'text-default-700' }
]

const LANGUAGES: readonly KunSelectOption<string>[] = [
  { value: 'zh-Hans', label: '简体中文' },
  { value: 'zh-Hant', label: '繁體中文' },
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'English' }
]

const single: GalleryCase[] = [
  {
    id: 'aria-w-full-sm-max-w-40',
    node: (
      <KunSelect
        aria-label="搜索类型"
        className="w-full sm:max-w-40"
        onValueChange={noop}
        options={SEARCH_TYPE}
        value="content"
      />
    )
  },
  {
    id: 'aria-sm-w20',
    width: 160,
    node: (
      <KunSelect
        aria-label="每页显示数量"
        className="w-20"
        onValueChange={noop}
        options={PAGE_SIZE}
        size="sm"
        value={30}
      />
    )
  },
  {
    id: 'outside-left-sr-only',
    node: (
      <KunSelect
        className="w-full sm:max-w-40"
        classNames={{ label: 'sr-only' }}
        label="搜索类型"
        labelPlacement="outside-left"
        onValueChange={noop}
        options={SEARCH_TYPE}
        value="user"
      />
    )
  },
  {
    id: 'outside-left-sr-only-sm-w20',
    width: 160,
    node: (
      <KunSelect
        className="w-20"
        classNames={{ label: 'sr-only' }}
        label="每页显示数量"
        labelPlacement="outside-left"
        onValueChange={noop}
        options={PAGE_SIZE}
        size="sm"
        value={50}
      />
    )
  },
  {
    id: 'label-value',
    node: (
      <KunSelect
        label="推荐程度"
        onValueChange={noop}
        options={RECOMMEND}
        value="yes"
      />
    )
  },
  {
    id: 'label-empty',
    node: (
      <KunSelect
        label="推荐程度"
        onValueChange={noop}
        options={RECOMMEND}
        value={null}
      />
    )
  },
  {
    id: 'label-description-options',
    node: (
      <KunSelect
        label="客户端认证方式"
        onValueChange={noop}
        options={AUTH_METHODS}
        value="none"
      />
    )
  },
  {
    id: 'invalid-disabled-option',
    node: (
      <KunSelect
        errorMessage="请选择存储类型"
        isInvalid
        label="存储类型"
        onValueChange={noop}
        options={STORAGE}
        value={null}
      />
    )
  },
  {
    id: 'filter-sm-lg-placeholder',
    node: (
      <KunSelect
        label="类型筛选"
        onValueChange={noop}
        options={TYPE_FILTER}
        placeholder="选择类型"
        radius="lg"
        size="sm"
        startContent={<Filter className="size-4 text-default-400" />}
        value={null}
      />
    )
  },
  {
    id: 'filter-sm-lg-value',
    node: (
      <KunSelect
        label="类型筛选"
        onValueChange={noop}
        options={TYPE_FILTER}
        placeholder="选择类型"
        radius="lg"
        size="sm"
        startContent={<Filter className="size-4 text-default-400" />}
        value="all"
      />
    )
  }
].map((item) => ({ width: 300, states: SELECT_STATES, ...item }))

const multi: GalleryCase[] = [
  {
    id: 'required-invalid-empty',
    node: (
      <KunMultiSelect
        errorMessage="请选择至少一个语言"
        isInvalid
        isRequired
        label="语言"
        onValuesChange={noop}
        options={LANGUAGES}
        placeholder="请选择语言"
        values={[]}
      />
    )
  },
  {
    id: 'required-values',
    node: (
      <KunMultiSelect
        isRequired
        label="语言"
        onValuesChange={noop}
        options={LANGUAGES}
        placeholder="请选择语言"
        values={['zh-Hans', 'ja']}
      />
    )
  },
  {
    id: 'label-placeholder',
    node: (
      <KunMultiSelect
        label="主要语言"
        onValuesChange={noop}
        options={LANGUAGES}
        placeholder="请选择主要语言"
        values={[]}
      />
    )
  },
  {
    id: 'placeholder-only-sm-max-w-44',
    node: (
      <KunMultiSelect
        className="sm:max-w-44"
        onValuesChange={noop}
        options={LANGUAGES}
        placeholder="全部类型"
        values={[]}
      />
    )
  },
  {
    id: 'years-calendar-not-empty',
    node: (
      <KunMultiSelect
        allowEmpty={false}
        label="发售年份"
        onValuesChange={noop}
        options={YEARS}
        placeholder="选择年份"
        radius="lg"
        size="sm"
        startContent={<Calendar className="size-4 text-default-400" />}
        values={['2025', '2024']}
      />
    )
  }
].map((item) => ({ width: 300, states: SELECT_STATES, ...item }))

const disabled: GalleryCase[] = [
  {
    id: 'single-label-value',
    node: (
      <KunSelect
        isDisabled
        label="角色"
        onValueChange={noop}
        options={RECOMMEND}
        value="yes"
      />
    )
  },
  {
    id: 'multi-calendar',
    node: (
      <KunMultiSelect
        allowEmpty={false}
        isDisabled
        label="发售月份"
        onValuesChange={noop}
        options={YEARS}
        placeholder="选择月份"
        radius="lg"
        size="sm"
        startContent={<Calendar className="size-4 text-default-400" />}
        values={['all']}
      />
    )
  }
].map((item) => ({ width: 300, states: DISABLED_STATES, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'single', title: 'KunSelect', cases: single },
  { key: 'multi', title: 'KunMultiSelect', cases: multi },
  { key: 'disabled', title: 'isDisabled', cases: disabled }
]

export const SelectFamily = () => (
  <GalleryCells family="select" groups={GROUPS} />
)
