'use client'

import { callCommand } from '@milkdown/utils'
import { MenuButton } from './MenuButton'
import { createButtons } from './_buttonList'
import { VideoInsertButton } from './components/video/VideoInsertButton'
import { LinkInsertButton } from './components/link/LinkInsertButton'
import { ImageUploadButton } from './components/ImageUploadButton'
import { EmojiPicker } from './components/emoji/EmojiPicker'
import type { CmdKey } from '@milkdown/core'
import type { UseEditorReturn } from '@milkdown/react'

interface Props {
  editorInfo: UseEditorReturn
}

export const KunMilkdownPluginsMenu = ({ editorInfo }: Props) => {
  const { get } = editorInfo
  const call = <T,>(command: CmdKey<T>, payload?: T) => {
    return get()?.action(callCommand(command, payload))
  }

  const buttonList = createButtons(call)

  return (
    // 页面滚过编辑器时贴在顶栏下面: top-16 是顶栏的高度 (HeroUI Navbar 默认 4rem, TopBar 没有改;
    // --navbar-height 只写在 nav 元素自己身上, 这里读不到)。吸住时盖在正文上, 底色要不透明,
    // 取宿主卡片的底色, 没吸住时看不出来; z-1 让它压住正文 (编辑区外层是 relative), 又低于 @ 提及
    // 的下拉框 (z-10)、顶栏 (z-40) 及其移动端菜单 (z-30) 与弹窗。宿主卡片不能是滚动容器, 见宿主组件
    <div className="sticky top-16 z-1 flex flex-wrap bg-content1">
      {buttonList.map(({ tooltip, icon, onPress, ariaLabel }, index) => (
        <MenuButton
          key={index}
          tooltip={tooltip}
          icon={icon}
          onPress={onPress}
          ariaLabel={ariaLabel}
        />
      ))}

      <EmojiPicker editorInfo={editorInfo} />

      <ImageUploadButton editorInfo={editorInfo} />

      <LinkInsertButton call={call} />

      <VideoInsertButton call={call} />
    </div>
  )
}
