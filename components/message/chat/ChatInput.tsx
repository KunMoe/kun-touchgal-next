'use client'

import { useState } from 'react'
import { Textarea } from '~/components/ui/Textarea'
import { Send } from 'lucide-react'
import { kunFetchPost } from '~/utils/kunFetch'
import type { KunApiOut } from '~/types/api/contract'
import type { KunIsoDate } from '~/types/date'
import { isKunEnterKey, isKunImeEnter } from '~/utils/kunKeyboard'
import { kunReplaceTextRange } from '~/utils/kunReplaceTextRange'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'

interface Props {
  conversationId: number
  onMessageSent: (message: {
    id: number
    content: string
    created: KunIsoDate
  }) => void
}

export const ChatInput = ({ conversationId, onMessageSent }: Props) => {
  const [content, setContent] = useState('')
  const [sending, setSending] = useState(false)

  const handleSend = async () => {
    // Enter 不经过按钮的 isPending, 在途期间接着打的下一条靠这里挡住
    if (sending) return

    const trimmedContent = content.trim()
    if (!trimmedContent) {
      return
    }

    if (trimmedContent.length > 2000) {
      toast.error('消息内容最多 2000 个字符')
      return
    }

    setSending(true)
    // 发出时就清空, 不等应答: 应答到达时框里已经是接着打的下一条, 那时再清会把它清掉, 留着原文则会
    // 与下一条连在一起再发一遍。失败时放回原文, 已经打了下一条的接在它前面
    setContent('')
    const response = await kunFetchPost<
      KunApiOut<'POST', '/message/conversation/[id]'>
    >(`/message/conversation/${conversationId}`, { content: trimmedContent })

    if (typeof response === 'string') {
      toast.error(response)
      setContent((current) => (current ? `${content}\n${current}` : content))
    } else {
      onMessageSent(response)
    }
    setSending(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isKunEnterKey(e)) {
      if (e.ctrlKey) {
        e.preventDefault()
        const target = e.target as HTMLTextAreaElement
        const start = target.selectionStart
        kunReplaceTextRange(
          target,
          start,
          target.selectionEnd,
          '\n',
          setContent
        )
        setTimeout(() => {
          target.selectionStart = target.selectionEnd = start + 1
        }, 0)
      } else {
        e.preventDefault()
        // 输入法选字的回车不算发送, Safari 只能靠 keyCode 229 识别
        if (isKunImeEnter(e)) return
        handleSend()
      }
    }
  }

  return (
    <div className="flex gap-2 items-end">
      <Textarea
        placeholder="输入消息... (按 Enter 发送，Ctrl+Enter 换行)"
        value={content}
        onValueChange={setContent}
        onKeyDown={handleKeyDown}
        minRows={1}
        maxRows={5}
        classNames={{
          inputWrapper: 'bg-default-100'
        }}
      />
      <KunButton
        color="primary"
        isIconOnly
        aria-label="发送"
        isPending={sending}
        // 在途时框是空的, 但不算禁用: 原生 disabled 会让按钮丢掉焦点
        isDisabled={!sending && !content.trim()}
        onPress={handleSend}
      >
        <Send className="size-4" />
      </KunButton>
    </div>
  )
}
