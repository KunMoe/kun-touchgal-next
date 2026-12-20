'use client'

import { Search } from 'lucide-react'
import { Autocomplete, AutocompleteItem } from '~/components/ui/Autocomplete'
import { Avatar } from '~/components/ui/Avatar'
import { GalleryCells } from '../_gallery/Cells'
import { GALLERY_AVATAR_SRC } from './media'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// components/admin/AdminUserFilter.tsx 的按用户名找人 (后台评论 / 评价 / 资源列表)。
// 输入框的文字与候选是受控的定值 (不打字): 聚焦即打开弹层 (Tab 进来就是 focus 态),
// open 态在打开之后再按 ArrowDown, 虚拟焦点落到第一行 (DOM 焦点留在输入框)。
// 动作模式 (onAction) 是 components/settings/user/BlockedTags.tsx 的屏蔽标签: 打字才打开, 所以
// focus 态没有弹层; open 态的 ArrowDown 打开它, 虚拟焦点落到第一行
const noop = () => {}

interface FilterUser {
  id: number
  name: string
  avatar: string
}

// 有头像的一个、没头像 (显示首字母) 的一个, 都含 'ku'
const USERS: readonly FilterUser[] = [
  { id: 11, name: 'kun', avatar: GALLERY_AVATAR_SRC },
  { id: 12, name: 'kurumi', avatar: '' }
]

const filter = (
  input: string,
  users: readonly FilterUser[],
  isLoading = false
) => (
  <Autocomplete
    fullWidth
    isClearable
    placeholder="输入用户名搜索..."
    startContent={<Search className="text-default-300" size={20} />}
    inputValue={input}
    isLoading={isLoading}
    items={users}
    onInputChange={noop}
    onSelectionChange={noop}
  >
    {(user) => (
      <AutocompleteItem key={user.id} textValue={user.name}>
        <div className="flex items-center gap-2">
          <Avatar
            src={user.avatar}
            size="sm"
            showFallback
            name={user.name.charAt(0).toUpperCase()}
          />
          <span>{user.name}</span>
        </div>
      </AutocompleteItem>
    )}
  </Autocomplete>
)

const CASES: GalleryCase[] = [
  {
    // 空输入: 静止与悬停; 聚焦即打开空的弹层
    id: 'user-empty',
    node: filter('', []),
    height: 150,
    states: ['hover', 'focus']
  },
  {
    id: 'user-rows',
    node: filter('ku', USERS),
    height: 208,
    states: ['focus', 'open']
  },
  {
    id: 'user-no-match',
    node: filter('zzz', []),
    height: 150,
    states: ['focus']
  },
  {
    id: 'user-loading',
    node: filter('ku', [], true),
    height: 150,
    states: ['focus']
  }
]

interface BlockTag {
  id: number
  name: string
  count: number
}

const TAGS: readonly BlockTag[] = [
  { id: 31, name: '纯爱', count: 1024 },
  { id: 32, name: '纯爱战士', count: 12 }
]

const blockTags = (input: string, tags: readonly BlockTag[]) => (
  <Autocomplete
    fullWidth
    isClearable
    placeholder="输入标签名称"
    startContent={<Search className="size-4 text-default-400" />}
    inputValue={input}
    items={tags}
    onInputChange={noop}
    onAction={noop}
  >
    {(tag) => (
      <AutocompleteItem
        key={tag.id}
        textValue={tag.name}
        className="min-h-11"
        endContent={
          <span className="text-xs text-default-400">{tag.count} 个游戏</span>
        }
      >
        {tag.name}
      </AutocompleteItem>
    )}
  </Autocomplete>
)

const ACTION_CASES: GalleryCase[] = [
  {
    // 聚焦不打开, 按 ↓ 才打开
    id: 'tag-rows',
    node: blockTags('纯爱', TAGS),
    height: 208,
    states: ['focus', 'open']
  }
]

// 弹层在进场动画途中量位置: 停稳之后重新定位一次再截 (Cells.tsx 的 remeasure)
const GROUPS: readonly GalleryGroup[] = [
  {
    key: 'user',
    title: 'Autocomplete (后台按用户名找人)',
    cases: CASES.map((item) => ({ width: 320, remeasure: true, ...item }))
  },
  {
    key: 'tag',
    title: 'Autocomplete 的动作模式 (设置页屏蔽标签)',
    cases: ACTION_CASES.map((item) => ({
      width: 320,
      remeasure: true,
      ...item
    }))
  }
]

export const AutocompleteFamily = () => (
  <GalleryCells family="autocomplete" groups={GROUPS} />
)
