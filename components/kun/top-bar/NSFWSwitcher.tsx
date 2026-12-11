'use client'

import { DropdownItem, DropdownMenu } from '~/components/ui/Dropdown'
import { useSettingStore } from '~/store/settingStore'
import { Ban, CircleSlash, ShieldCheck } from 'lucide-react'
import type { JSX } from 'react'

const themeIconMap: Record<string, JSX.Element> = {
  sfw: <ShieldCheck className="size-5" />,
  nsfw: <Ban className="size-5" />,
  all: <CircleSlash className="size-5" />
}

// 头像菜单里「网站内容显示」那一行的内容: 文字加当前模式的图标 (行本身是带子菜单的菜单项)
export const NSFWSwitcherLabel = () => {
  const mode = useSettingStore((state) => state.data.kunNsfwEnable)
  const themeIcon = themeIconMap[mode] || themeIconMap['all']

  return (
    <div className="flex justify-between">
      <span>网站内容显示</span>
      <span className="text-default-700">{themeIcon}</span>
    </div>
  )
}

// 上面那一行的子菜单: 单选、不能清空, 选中即写设置并整页刷新
export const NSFWSwitcher = () => {
  const settings = useSettingStore((state) => state.data)
  const setData = useSettingStore((state) => state.setData)

  return (
    <DropdownMenu
      disallowEmptySelection
      selectedKeys={new Set([settings.kunNsfwEnable])}
      selectionMode="single"
      onSelectionChange={(key) => {
        setData({
          ...settings,
          kunNsfwEnable: key.anchorKey ?? 'sfw'
        })
        location.reload()
      }}
    >
      {['sfw', 'nsfw', 'all'].map((key) => (
        <DropdownItem
          startContent={themeIconMap[key]}
          textValue={key}
          key={key}
          className="text-default-700"
        >
          {key === 'sfw' && '仅显示 SFW (内容安全) 的文章'}
          {key === 'nsfw' && '仅显示 NSFW (可能含有 R18) 的文章'}
          {key === 'all' && '同时显示 SFW 和 NSFW 的文章'}
        </DropdownItem>
      ))}
    </DropdownMenu>
  )
}
