'use client'

import { Avatar } from '~/components/ui/Avatar'
import { Listbox, ListboxItem } from '~/components/ui/Listbox'
import { GalleryCells } from '../_gallery/Cells'
import { GALLERY_AVATAR_SRC } from './media'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// components/kun/MentionUserList.tsx 的 @ 提及候选, 外面是 components/kun/editor/MentionListDropdown.tsx
// 那层框 (去掉 fixed 定位)。列表在页面里, 不是弹层: 悬停对着第一行, 聚焦是 Tab 进列表 (落在第一行;
// 空列表落在列表本身)
const noop = () => {}

interface MentionUser {
  id: number
  name: string
  avatar: string
}

const USERS: readonly MentionUser[] = [
  { id: 21, name: 'kun', avatar: GALLERY_AVATAR_SRC },
  { id: 22, name: 'kurumi', avatar: '' },
  { id: 23, name: 'alice', avatar: '' },
  { id: 24, name: 'bob', avatar: '' }
]

const mentionList = (users: readonly MentionUser[]) => (
  <div className="w-full px-1 py-2 shadow max-w-64 bg-background border rounded-lg border-default-200 dark:border-default-100">
    <Listbox
      aria-label="User mentions"
      classNames={{
        base: 'max-w-xs',
        list: 'max-h-[300px] overflow-scroll scrollbar-hide !p-0 !m-0'
      }}
      items={users}
      selectionMode="single"
      variant="flat"
      onSelectionChange={noop}
      disabledKeys={['null']}
    >
      {users.length ? (
        (user) => (
          <ListboxItem key={user.id} textValue={user.name}>
            <div className="flex items-center gap-2">
              <Avatar
                alt={user.name}
                className="w-8 h-8 shrink-0"
                src={user.avatar}
              />
              <span className="text-sm">{user.name}</span>
            </div>
          </ListboxItem>
        )
      ) : (
        <ListboxItem
          key="null"
          textValue="null"
          classNames={{
            base: 'w-64',
            wrapper: 'w-full'
          }}
        >
          继续输入以自动查找用户
        </ListboxItem>
      )}
    </Listbox>
  </div>
)

const cases: GalleryCase[] = [
  {
    id: 'mention-rows',
    node: mentionList(USERS),
    width: 300,
    states: ['hover', 'focus'],
    target: '[role="option"]'
  },
  {
    id: 'mention-empty',
    node: mentionList([]),
    width: 300,
    states: ['focus']
  }
]

const GROUPS: readonly GalleryGroup[] = [
  { key: 'mention', title: 'Listbox (@ 提及候选)', cases }
]

export const ListboxFamily = () => (
  <GalleryCells family="listbox" groups={GROUPS} />
)
