'use client'

import { useState } from 'react'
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
import type { Patch } from '~/types/api/patch'

interface FeedbackDialogContentFallbackProps {
  inputValue: string
  onInputChange: (value: string) => void
  onClose: () => void
}

const FeedbackDialogContentFallback = ({
  inputValue,
  onInputChange,
  onClose
}: FeedbackDialogContentFallbackProps) => {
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
    fallback: ({ inputValue, onInputChange, onClose }) => (
      <FeedbackDialogContentFallback
        inputValue={inputValue}
        onInputChange={onInputChange}
        onClose={onClose}
      />
    )
  }
)

interface Props {
  patch: Patch
}

export const FeedbackButton = ({ patch }: Props) => {
  const [isOpen, setIsOpen] = useState(false)
  const [inputValue, setInputValue] = useState('')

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
            />
          </ModalContent>
        </Modal>
      )}
    </>
  )
}
