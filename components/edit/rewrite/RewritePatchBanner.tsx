'use client'

import toast from 'react-hot-toast'
import { useEffect, useState } from 'react'
import { Button } from '@heroui/button'
import { Checkbox } from '@heroui/checkbox'
import { ModalBody, ModalFooter } from '@heroui/modal'
import { kunFetchFormData } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { KunImageCropper } from '~/components/kun/cropper/KunImageCropper'
import type { KunImageEditResult } from '~/components/kun/cropper/render'
import { KunButton } from '~/components/ui/Button'

interface Props {
  patchId: number
  onClose: () => void
}

export const RewritePatchBanner = ({ patchId, onClose }: Props) => {
  // 封面与原图只作为一对存取
  const [edited, setEdited] = useState<KunImageEditResult | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [discardOld, setDiscardOld] = useState(false)

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const removeBanner = async () => {
    setPreviewUrl('')
    setEdited(null)
  }

  const [updating, setUpdating] = useState(false)
  const handleUpdateBanner = async () => {
    if (!edited) {
      toast.error('请选择一张新的预览图片')
      return
    }

    const formData = new FormData()
    formData.append('patchId', patchId.toString())
    formData.append('image', edited.cropped)
    formData.append('imageOriginal', edited.original)
    if (discardOld) {
      formData.append('discardOld', 'true')
    }

    setUpdating(true)

    try {
      const res = await kunFetchFormData<KunResponse<{ banner: string }>>(
        '/patch/banner',
        formData
      )
      kunErrorHandler(res, () => {
        setEdited(null)
        setPreviewUrl('')
        toast.success('更新图片成功, 刷新页面即可看到新图片')
        onClose()
      })
    } catch (error) {
      errorReporter(error)
    } finally {
      setUpdating(false)
    }
  }

  const onComplete = (result: KunImageEditResult) => {
    setEdited(result)
    setPreviewUrl(URL.createObjectURL(result.cropped))
  }

  return (
    <>
      <ModalBody>
        <KunImageCropper
          aspect={{ x: 16, y: 9 }}
          previewUrl={previewUrl}
          description="您的预览图片将会被固定为 1920 × 1080 分辨率"
          onComplete={onComplete}
          onRemove={removeBanner}
        />

        <p>更改后刷新页面即可看到新图片</p>
        <Checkbox isSelected={discardOld} onValueChange={setDiscardOld}>
          立即删除旧图片 (撤下违规图片时勾选, 否则旧图片保留 24 小时)
        </Checkbox>
      </ModalBody>

      <ModalFooter>
        <Button variant="light" onPress={onClose}>
          取消
        </Button>
        <KunButton
          color="danger"
          onPress={handleUpdateBanner}
          isPending={updating}
        >
          更改
        </KunButton>
      </ModalFooter>
    </>
  )
}

export default RewritePatchBanner
