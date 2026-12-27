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
    // Enter 路径绕过按钮的 isLoading, 在途期间 content 未清空, 必须在这里防重入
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
    // kunFetch 非 2xx 会抛错, 没有 finally 复位 sending 的话上面的守卫会把 Enter 一起锁死
    try {
      const response = await kunFetchPost<
        KunApiOut<'POST', '/message/conversation/[id]'>
      >(`/message/conversation/${conversationId}`, { content: trimmedContent })

      if (typeof response === 'string') {
        toast.error(response)
      } else {
        setContent('')
        onMessageSent(response)
      }
    } catch {
      toast.error('发送消息失败, 请重试')
    } finally {
      setSending(false)
    }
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
        isDisabled={!content.trim()}
        onPress={handleSend}
      >
        <Send className="size-4" />
      </KunButton>
    </div>
  )
}
