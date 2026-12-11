'use client'

import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import type * as z from 'zod'
import { KunButton } from '~/components/ui/Button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { Input } from '~/components/ui/Input'
import { Textarea } from '~/components/ui/Textarea'
import type { updateTagSchema } from '~/validations/tag'
import { kunFetchPut } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { aliasKey } from '~/utils/term/normalize'
import { addKunListItem } from '~/utils/kunListInput'
import toast from 'react-hot-toast'
import type { TagDetail } from '~/types/api/tag'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'
import { KunListInput } from '~/components/kun/form/KunListInput'

type UpdateTagData = z.infer<typeof updateTagSchema>

interface Props {
  tag: TagDetail
  isOpen: boolean
  onClose: () => void
  onSuccess: (tag: TagDetail) => void
}

export const EditTagModal = ({ tag, isOpen, onClose, onSuccess }: Props) => {
  const [input, setInput] = useState('')
  // 在途记在弹窗外面: 弹窗一关, ModalContent 连同里面的 KunForm 就卸载了。请求还没回来时
  // 重开弹窗, 表单自己记的在途已经丢了, 不传进去就能再提交一次
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { register, getValues, watch, setValue, reset } =
    useForm<UpdateTagData>({
      defaultValues: {
        tagId: tag.id,
        name: tag.name,
        introduction: tag.introduction || '',
        alias: tag.alias || []
      }
    })

  useEffect(() => {
    if (isOpen) {
      reset({
        tagId: tag.id,
        name: tag.name,
        introduction: tag.introduction || '',
        alias: tag.alias || []
      })
    }
  }, [isOpen, tag, reset])

  const handleUpdateTag = async () => {
    if (!watch().alias) {
      return
    }
    // 输入框里还没加进列表的别名随提交一起并入; 与已有的重复时照旧提示, 提交继续
    const added = addKunListItem(getValues().alias, input, aliasKey)
    if (added.ok) {
      setValue('alias', added.next)
      setInput('')
    } else if (added.reason === 'duplicate') {
      toast.error('标签已存在, 请更换')
    }

    setIsSubmitting(true)
    try {
      const res = await kunFetchPut('/tag', watch())

      kunErrorHandler(res, (value) => {
        reset()
        toast.success(
          '标签重新编辑成功, 由于缓存影响, 您的更改将在至多 30 秒后生效'
        )
        onSuccess(value)
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleClose = () => {
    reset()
    onClose()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="xl"
      scrollBehavior="inside"
    >
      <ModalContent>
        <KunForm
          className="contents"
          isPending={isSubmitting}
          onSubmit={handleUpdateTag}
        >
          <ModalHeader>编辑标签</ModalHeader>
          <ModalBody>
            <div className="space-y-4">
              <Input
                {...register('name')}
                label="标签名称"
                placeholder="输入标签名称"
              />

              <Textarea
                {...register('introduction')}
                label="标签简介"
                placeholder="输入标签简介"
              />

              <KunListInput
                label="别名"
                placeholder="可以按回车添加别名"
                values={watch().alias}
                onChange={(next) => setValue('alias', next)}
                normalize={aliasKey}
                duplicateMessage="标签已存在, 请更换"
                draft={input}
                onDraftChange={setInput}
              />
            </div>
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={handleClose}>
              取消
            </KunButton>
            <KunSubmitButton color="primary">保存</KunSubmitButton>
          </ModalFooter>
        </KunForm>
      </ModalContent>
    </Modal>
  )
}
