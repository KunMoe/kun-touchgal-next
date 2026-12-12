'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { Textarea } from '~/components/ui/Textarea'
import { ModalBody, ModalFooter } from '~/components/ui/Modal'
import toast from 'react-hot-toast'
import { kunFetchPost } from '~/utils/kunFetch'
import { KunButton } from '~/components/ui/Button'
import type { RefObject } from 'react'

// 加载占位的输入框被换下时留下的选区 (FeedbackButton 里的占位写, 这里挂载时读)
export interface FeedbackDraftFocus {
  start: number
  end: number
  direction: HTMLTextAreaElement['selectionDirection']
}

interface Props {
  patchId: number
  inputValue: string
  onInputChange: (value: string) => void
  onSubmitSuccess: () => void
  onClose: () => void
  draftFocusRef: RefObject<FeedbackDraftFocus | null>
}

export const FeedbackDialog = ({
  patchId,
  inputValue,
  onInputChange,
  onSubmitSuccess,
  onClose,
  draftFocusRef
}: Props) => {
  const [submitting, setSubmitting] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // 用户正在占位的输入框里打字时换成了这个表单: 接过焦点与选区, 接着敲的字落在这里。占位没留下选区
  // (焦点不在输入框里, 或者表单是直接打开的) 就不动焦点。输入法选字途中换过来的, 没上屏的那段原样
  // 留在框里, 交接不了 (输入法的会话跟着旧节点一起没了)
  useLayoutEffect(() => {
    const draftFocus = draftFocusRef.current
    const textarea = textareaRef.current
    if (!draftFocus || !textarea) {
      return
    }
    draftFocusRef.current = null
    textarea.focus({ preventScroll: true })
    textarea.setSelectionRange(
      draftFocus.start,
      draftFocus.end,
      draftFocus.direction
    )
  }, [draftFocusRef])

  const handleSubmitFeedback = async () => {
    setSubmitting(true)
    const res = await kunFetchPost('/patch/feedback', {
      patchId,
      content: inputValue
    })
    // 失败时弹窗不关, 可以直接重试
    if (typeof res === 'string') {
      toast.error(res)
    } else {
      onSubmitSuccess()
      toast.success('提交反馈成功')
      onClose()
    }
    setSubmitting(false)
  }

  return (
    <>
      <ModalBody>
        <Textarea
          ref={textareaRef}
          label="反馈内容"
          isRequired
          minRows={4}
          placeholder="请填写反馈内容 (游戏错误, 资源失效, 游戏介绍错误等等, 请尽可能详细并指明具体的位置)"
          value={inputValue}
          onChange={(event) => onInputChange(event.target.value)}
        />
      </ModalBody>
      <ModalFooter>
        <KunButton variant="light" onPress={onClose}>
          取消
        </KunButton>
        <KunButton
          color="primary"
          onPress={handleSubmitFeedback}
          isPending={submitting}
        >
          提交
        </KunButton>
      </ModalFooter>
    </>
  )
}

export default FeedbackDialog
