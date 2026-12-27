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
import { Link2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { insertKunLinkCommand } from './linkPlugin'
import type { CmdKey } from '@milkdown/core'

interface LinkInsertButtonProps {
  call: <T>(command: CmdKey<T>, payload?: T | undefined) => boolean | undefined
}

export const LinkInsertButton = ({ call }: LinkInsertButtonProps) => {
  const [link, setLink] = useState('')
  const [text, setText] = useState('')
  const [isOpen, setIsOpen] = useState(false)

  const handleLinkInsert = () => {
    if (call(insertKunLinkCommand.key, { href: link, text }) === false) {
      toast.error('链接地址无效或协议不受支持')
      return
    }
    setLink('')
    setText('')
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
        <KunButton isIconOnly variant="light" aria-label="插入链接">
          <Tooltip content="插入链接" offset={16}>
            {/* 停靠点是外面的按钮: 盖掉 Tooltip 给触发器补的 tabIndex 0 */}
            <Link2 tabIndex={-1} className="size-6" />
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
              输入链接信息
            </p>
            <div className="flex w-full flex-col gap-3.5">
              <Input
                value={text}
                onChange={(e) => setText(e.target.value)}
                label="链接文本"
                placeholder="显示的文本"
                size="sm"
                variant="bordered"
              />
              <Input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                label="链接 URL"
                placeholder="https://example.com"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                size="sm"
                variant="bordered"
              />
            </div>
            <KunButton
              size="sm"
              variant="solid"
              color="primary"
              onPress={handleLinkInsert}
              className="w-full"
              isDisabled={!link || !text}
            >
              确定插入
            </KunButton>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
