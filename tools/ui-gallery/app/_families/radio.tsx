'use client'

import { Radio, RadioGroup } from '~/components/ui/Radio'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// 调用点都是受控的 (value + onValueChange), 格子照写, 回调是空函数: 截图时按下松开也不会改选中项。
// 悬停 / 按下对着组里第一个单选
const noop = () => {}

// 群发邮件的模板选择 (components/admin/email/EmailTemplate.tsx): 带组标签
const labelled: GalleryCase[] = [
  {
    id: 'template-first-selected',
    node: (
      <RadioGroup label="请选择邮件模板" onValueChange={noop} value="touchgal">
        <Radio value="touchgal">TouchGal 全体消息</Radio>
        <Radio value="announcement">TouchGal 重要公告</Radio>
      </RadioGroup>
    )
  },
  {
    id: 'template-second-selected',
    node: (
      <RadioGroup
        label="请选择邮件模板"
        onValueChange={noop}
        value="announcement"
      >
        <Radio value="touchgal">TouchGal 全体消息</Radio>
        <Radio value="announcement">TouchGal 重要公告</Radio>
      </RadioGroup>
    )
  }
].map((item) => ({ width: 240, states: BUTTON_STATES, ...item }))

// 发布资源的分区选择 (components/patch/resource/publish/ResourceSectionSelect.tsx): 没有可见的组标签
// (名字由 aria-label 给), 表单里总有一个分区 (按角色预选 galgame 或 patch), 校验失败时带错误
const section: GalleryCase[] = [
  {
    id: 'section-galgame-selected',
    node: (
      <RadioGroup
        aria-label="请选择资源的类别"
        onValueChange={noop}
        value="galgame"
      >
        <Radio value="galgame">Galgame 资源</Radio>
        <Radio value="patch">Galgame 补丁</Radio>
      </RadioGroup>
    )
  },
  {
    id: 'section-patch-selected',
    node: (
      <RadioGroup
        aria-label="请选择资源的类别"
        onValueChange={noop}
        value="patch"
      >
        <Radio value="galgame">Galgame 资源</Radio>
        <Radio value="patch">Galgame 补丁</Radio>
      </RadioGroup>
    )
  },
  {
    id: 'section-invalid',
    node: (
      <RadioGroup
        aria-label="请选择资源的类别"
        errorMessage="资源链接类型仅能为 Galgame 或补丁"
        isInvalid
        onValueChange={noop}
        value="patch"
      >
        <Radio value="galgame">Galgame 资源</Radio>
        <Radio value="patch">Galgame 补丁</Radio>
      </RadioGroup>
    )
  }
].map((item) => ({ width: 240, states: BUTTON_STATES, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'labelled', title: '带组标签', cases: labelled },
  { key: 'section', title: '没有组标签', cases: section }
]

export const RadioFamily = () => <GalleryCells family="radio" groups={GROUPS} />
