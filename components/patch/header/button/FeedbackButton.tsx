'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { MessageCircleQuestion } from 'lucide-react'
import { kunLazy, kunPreloadIntentProps } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import type { RefObject } from 'react'
import type { Patch } from '~/types/api/patch'
import type { FeedbackDraftFocus } from './FeedbackDialog'

interface FeedbackDialogContentFallbackProps {
  inputValue: string
  onInputChange: (value: string) => void
  onClose: () => void
  draftFocusRef: RefObject<FeedbackDraftFocus | null>
}

const FeedbackDialogContentFallback = ({
  inputValue,
  onInputChange,
  onClose,
  draftFocusRef
}: FeedbackDialogContentFallbackProps) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // 真表单到了, 这个占位连同输入框被换掉。正在里面打字的话, 把选区留给同一次提交里挂载的真输入框
  // (FeedbackDialog 挂载时接手), 不然焦点掉到弹窗的「关闭」钮上, 紧接着敲的字就丢了。这段清理跑在节点
  // 移除之前, 那一刻焦点还在输入框上; 没人接手 (弹窗被关掉、分块没取到) 就在这次提交之后作废,
  // 不留给下一次打开
  useLayoutEffect(() => {
    const textarea = textareaRef.current
    return () => {
      if (!textarea || document.activeElement !== textarea) {
        return
      }
      draftFocusRef.current = {
        start: textarea.selectionStart,
        end: textarea.selectionEnd,
        direction: textarea.selectionDirection
      }
      queueMicrotask(() => {
        draftFocusRef.current = null
      })
    }
  }, [draftFocusRef])

  return (
    <>
      <ModalBody>
        <div className="flex flex-col">
          <label
            className="block pb-2 text-sm text-foreground"
            htmlFor="feedback-fallback"
          >
            反馈内容 <span className="text-danger">*</span>
          </label>
          <textarea
            ref={textareaRef}
            id="feedback-fallback"
            className="min-h-28 w-full resize-none rounded-xl bg-default-100 px-3 py-2 text-sm outline-none transition-colors focus:ring-2 focus:ring-focus"
            placeholder="请填写反馈内容 (游戏错误, 资源失效, 游戏介绍错误等等, 请尽可能详细并指明具体的位置)"
            value={inputValue}
            onChange={(event) => onInputChange(event.target.value)}
          />
        </div>
      </ModalBody>
      <ModalFooter>
        <KunButton variant="light" onPress={onClose}>
          取消
        </KunButton>
        <KunButton color="primary">提交</KunButton>
      </ModalFooter>
    </>
  )
}

// 占位与真表单同形, 分块到之前就能打字 (草稿在父组件里)
const FeedbackDialog = kunLazy(
  () => import('./FeedbackDialog').then((module) => module.default),
  {
    fallback: ({ inputValue, onInputChange, onClose, draftFocusRef }) => (
      <FeedbackDialogContentFallback
        inputValue={inputValue}
        onInputChange={onInputChange}
        onClose={onClose}
        draftFocusRef={draftFocusRef}
      />
    ),
    failed: kunLazyDialogFailed
  }
)

interface Props {
  patch: Patch
}

export const FeedbackButton = ({ patch }: Props) => {
  const [isOpen, setIsOpen] = useState(false)
  const [inputValue, setInputValue] = useState('')
  const draftFocusRef = useRef<FeedbackDraftFocus | null>(null)

  return (
    <>
      <KunButton
        variant="bordered"
        isIconOnly
        aria-label="游戏反馈"
        title="游戏反馈"
        onPress={() => setIsOpen(true)}
        {...kunPreloadIntentProps(FeedbackDialog)}
        size="sm"
      >
        <MessageCircleQuestion className="size-4" />
      </KunButton>

      {isOpen && (
        <Modal isOpen={isOpen} onClose={() => setIsOpen(false)}>
          <ModalContent>
            <ModalHeader className="flex flex-col gap-1">
              提交 Galgame 反馈
            </ModalHeader>
            <FeedbackDialog
              patchId={patch.id}
              inputValue={inputValue}
              onInputChange={setInputValue}
              onSubmitSuccess={() => setInputValue('')}
              onClose={() => setIsOpen(false)}
              draftFocusRef={draftFocusRef}
            />
          </ModalContent>
        </Modal>
      )}
    </>
  )
}
