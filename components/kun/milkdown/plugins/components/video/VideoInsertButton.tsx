'use client'

import { useState } from 'react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '~/components/ui/Popover'
import { KunButton } from '~/components/ui/Button'
import { Input } from '~/components/ui/Input'
import { Tooltip } from '~/components/ui/Tooltip'
import { Video } from 'lucide-react'
import toast from 'react-hot-toast'
import { insertKunVideoCommand } from './videoPlugin'
import type { CmdKey } from '@milkdown/core'

interface VideoInsertButtonProps {
  call: <T>(command: CmdKey<T>, payload?: T | undefined) => boolean | undefined
}

export const VideoInsertButton = ({ call }: VideoInsertButtonProps) => {
  const [link, setLink] = useState('')
  const [isOpen, setIsOpen] = useState(false)

  const handleVideoInsert = () => {
    if (call(insertKunVideoCommand.key, { src: link }) === false) {
      toast.error('视频地址无效, 仅支持 http / https 链接')
      return
    }
    setLink('')
    setIsOpen(false)
  }

  return (
    <Popover
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      placement="bottom"
      offset={10}
    >
      <PopoverTrigger>
        <KunButton isIconOnly variant="light" aria-label="插入视频">
          <Tooltip content="插入视频" offset={16}>
            {/* 停靠点是外面的按钮: 盖掉 Tooltip 给触发器补的 tabIndex 0 */}
            <Video tabIndex={-1} className="size-6" />
          </Tooltip>
        </KunButton>
      </PopoverTrigger>
      <PopoverContent className="w-[280px]">
        {(titleProps) => (
          <div className="w-full space-y-3.5 p-2.5">
            <p
              className="text-sm font-semibold text-foreground"
              {...titleProps}
            >
              插入视频
            </p>
            <Input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              label="视频 URL"
              placeholder="https://example.com/video.mp4"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              size="sm"
              variant="bordered"
            />
            <KunButton
              size="sm"
              variant="solid"
              color="primary"
              onPress={handleVideoInsert}
              className="w-full"
            >
              确定插入
            </KunButton>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
