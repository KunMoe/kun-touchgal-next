'use client'

import { Search } from 'lucide-react'
import { Autocomplete, AutocompleteItem } from '~/components/ui/Autocomplete'
import { Avatar } from '~/components/ui/Avatar'
import { GalleryCells } from '../_gallery/Cells'
import { GALLERY_AVATAR_SRC } from './media'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// components/admin/AdminUserFilter.tsx 的按用户名找人 (后台评论 / 评价 / 资源列表)。
// 输入框的文字与候选是受控的定值 (不打字): 聚焦即打开弹层 (Tab 进来就是 focus 态),
// open 态在打开之后再按 ArrowDown, 虚拟焦点落到第一行 (DOM 焦点留在输入框)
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

const GROUPS: readonly GalleryGroup[] = [
  {
    key: 'user',
    title: 'Autocomplete (后台按用户名找人)',
    // 弹层在进场动画途中量位置: 停稳之后重新定位一次再截 (Cells.tsx 的 remeasure)
    cases: CASES.map((item) => ({ width: 320, remeasure: true, ...item }))
  }
]

export const AutocompleteFamily = () => (
  <GalleryCells family="autocomplete" groups={GROUPS} />
)
