'use client'

import toast from 'react-hot-toast'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { cn } from '~/utils/cn'

interface ImageUploaderProps {
  onImageSelect: (dataUrl: string) => void
}

// 焦点在输入框或简介编辑器里时, 不带图片的粘贴是给它的文字
const isEditableTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement)

export const KunImageUploader = ({ onImageSelect }: ImageUploaderProps) => {
  const [isDragging, setIsDragging] = useState(false)
  const zoneRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleFileSelect = (file: File) => {
    if (!file) {
      toast.error('未检测到图片文件输入')
      return
    }
    if (!file.type.startsWith('image/')) {
      toast.error('您输入的文件不是图片格式')
      return
    }

    const reader = new FileReader()
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string') {
        onImageSelect(reader.result)
      }
    })
    reader.readAsDataURL(file)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFileSelect(e.target.files[0])
    }
    e.target.value = ''
  }

  // 鼠标悬停在虚线框上时, 粘贴的图片与在文件选择框里选的那一张走同一条路。
  // - paste 事件发在焦点所在处 (没有焦点时是 body), 不发在鼠标下面, 所以挂在 document 上, 事件来了再问
  //   :hover; 裁剪弹窗盖住虚线框时 :hover 为假, 不会隔着弹窗再收一张
  // - 捕获阶段加 stopPropagation: 焦点在简介的可视化编辑器里时, 它自己也收粘贴的图片 (传到图床并插进正文),
  //   不拦就是一张图进两处
  const handlePaste = useEffectEvent((event: ClipboardEvent) => {
    if (!zoneRef.current?.matches(':hover')) {
      return
    }

    const image = Array.from(event.clipboardData?.files ?? []).find((file) =>
      file.type.startsWith('image/')
    )
    if (!image) {
      if (!isEditableTarget(event.target)) {
        toast.error('剪贴板里没有图片')
      }
      return
    }

    event.preventDefault()
    event.stopPropagation()
    handleFileSelect(image)
  })

  useEffect(() => {
    const listener = (event: ClipboardEvent) => handlePaste(event)
    document.addEventListener('paste', listener, true)
    return () => document.removeEventListener('paste', listener, true)
  }, [])

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileSelect(e.dataTransfer.files[0])
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }

  // 虚线框整个是一个原生 <button>: 点它 (键盘是 Enter / 空格) 代不可见的文件输入框打开选择框, 拖放与
  // 悬停粘贴也落在它身上。输入框是它的兄弟节点, 按钮里不能再放交互内容
  return (
    <>
      <button
        ref={zoneRef}
        type="button"
        className={cn(
          'flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          isDragging
            ? 'border-primary bg-primary/10'
            : 'border-default-300 bg-default-50/40 hover:border-primary hover:bg-primary/5 dark:bg-default-100/20'
        )}
        onClick={() => inputRef.current?.click()}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        <span className="mb-2 flex size-9 items-center justify-center rounded-full bg-default-100 text-default-500">
          <Upload className="size-4" aria-hidden="true" />
        </span>
        <span className="text-sm font-medium text-foreground">
          选择、拖放或悬停 Ctrl + V 粘贴图片
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />
    </>
  )
}
