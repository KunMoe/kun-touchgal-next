'use client'

import toast from 'react-hot-toast'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { ImagePlus, Upload } from 'lucide-react'
import { cn } from '~/utils/cn'

interface ImageUploaderProps {
  onImageSelect?: (dataUrl: string) => void
  // 批量选图或拖放多张时按选定顺序一次交出; 未传时逐张回落到 onImageSelect
  onImagesSelect?: (dataUrls: string[]) => void
  multiple?: boolean
  compact?: boolean
  title?: string
  subtitle?: string
  dragTitle?: string
  isInvalid?: boolean
  isLoading?: boolean
  // 停用: 点击、拖放、粘贴都不收。调用方的表单正在提交时用, 这时选的图进不了这一次提交
  isDisabled?: boolean
  className?: string
}

// 焦点在输入框或简介编辑器里时, 不带图片的粘贴是给它的文字
const isEditableTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement)

const readFileAsDataUrl = (file: File) =>
  new Promise<string | null>((resolve) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      resolve(typeof reader.result === 'string' ? reader.result : null)
    })
    reader.addEventListener('error', () => resolve(null))
    reader.readAsDataURL(file)
  })

export const KunImageUploader = ({
  onImageSelect,
  onImagesSelect,
  multiple = false,
  compact = false,
  title = '选择、拖放或悬停 Ctrl + V 粘贴图片',
  subtitle,
  dragTitle = '松开鼠标以导入图片',
  isInvalid = false,
  isLoading = false,
  isDisabled = false,
  className
}: ImageUploaderProps) => {
  const [isDragging, setIsDragging] = useState(false)
  const zoneRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // 读文件是异步的, 读完时看的是这一份而不是选图那一刻的 isDisabled: 选完图紧接着点了提交,
  // 读完时已经停用, 这一批同样不交出
  const disabledRef = useRef(isDisabled)
  useEffect(() => {
    disabledRef.current = isDisabled
  }, [isDisabled])

  const deliverDataUrls = (dataUrls: string[]) => {
    if (!dataUrls.length) {
      return
    }
    if (onImagesSelect) {
      onImagesSelect(dataUrls)
      return
    }
    for (const dataUrl of dataUrls) {
      onImageSelect?.(dataUrl)
    }
  }

  // 点击、拖放、粘贴三条路汇到这一个入口, 按选定顺序读取后交出
  const handleFileSelect = (files: readonly File[]) => {
    if (isDisabled) {
      return
    }

    if (!files.length) {
      toast.error('未检测到图片文件输入')
      return
    }

    const imageFiles = files.filter((file) => file.type.startsWith('image/'))
    if (!imageFiles.length) {
      toast.error('您输入的文件不是图片格式')
      return
    }

    const selected = multiple ? imageFiles : [imageFiles[0]]
    const skippedCount = multiple ? files.length - imageFiles.length : 0
    if (skippedCount > 0) {
      toast(`已跳过 ${skippedCount} 个非图片文件`)
    }

    void Promise.all(selected.map(readFileAsDataUrl)).then((results) => {
      if (disabledRef.current) {
        return
      }
      const dataUrls = results.filter((url): url is string => url !== null)
      deliverDataUrls(dataUrls)
    })
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFileSelect(Array.from(e.target.files))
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

    const images = Array.from(event.clipboardData?.files ?? []).filter((file) =>
      file.type.startsWith('image/')
    )
    if (!images.length) {
      if (!isEditableTarget(event.target)) {
        toast.error('剪贴板里没有图片')
      }
      return
    }

    event.preventDefault()
    event.stopPropagation()
    handleFileSelect(images)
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
      handleFileSelect(Array.from(e.dataTransfer.files))
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    if (!isDragging && !isDisabled) {
      setIsDragging(true)
    }
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    // 指针移到内部子节点也会触发 dragLeave, 只有真正离开虚线框本身才取消高亮
    if (
      e.relatedTarget instanceof Node &&
      e.currentTarget.contains(e.relatedTarget)
    ) {
      return
    }
    setIsDragging(false)
  }

  const stateClass = isDisabled
    ? 'cursor-not-allowed border-default-300 bg-default-50/40 opacity-60 dark:bg-default-100/20'
    : isDragging
      ? 'cursor-pointer border-primary bg-primary/10 ring-2 ring-primary/20'
      : isInvalid
        ? 'cursor-pointer border-danger-300 bg-danger-50/40 hover:border-danger hover:bg-danger-50/70 dark:border-danger-500/50 dark:bg-danger-500/10'
        : 'cursor-pointer border-default-300 bg-default-50/40 hover:border-primary/70 hover:bg-primary/5 dark:bg-default-100/20 dark:hover:bg-primary/10'

  const iconBadgeClass = isDisabled
    ? 'bg-default-100 text-default-600'
    : isDragging
      ? 'bg-primary text-primary-foreground'
      : isInvalid
        ? 'bg-danger/15 text-danger-600 dark:text-danger-500'
        : 'bg-default-100 text-default-600 group-hover:bg-primary/15 group-hover:text-primary'

  // 虚线框整个是一个原生 <button>: 点它 (键盘是 Enter / 空格) 代不可见的文件输入框打开选择框, 拖放与
  // 悬停粘贴也落在它身上。输入框是它的兄弟节点, 按钮里不能再放交互内容。
  // 停用时写 aria-disabled、不写原生 disabled: 拖到它上面的文件仍由它接住再丢掉, 不依赖浏览器给不给
  // 禁用的控件发拖放事件 (没人接的话, 文件会被浏览器当成导航打开)
  return (
    <>
      <button
        ref={zoneRef}
        type="button"
        aria-busy={isLoading || undefined}
        aria-disabled={isDisabled || undefined}
        className={cn(
          'group flex w-full rounded-xl border-2 border-dashed transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          compact
            ? 'flex-row items-center justify-between gap-3 px-4 py-3.5 text-left'
            : 'flex-col items-center justify-center gap-2.5 px-5 py-7 text-center',
          stateClass,
          className
        )}
        onClick={() => {
          if (!isDisabled) {
            inputRef.current?.click()
          }
        }}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        {compact ? (
          <span className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors',
                iconBadgeClass
              )}
            >
              {multiple ? (
                <ImagePlus className="size-5" aria-hidden="true" />
              ) : (
                <Upload className="size-5" aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0 space-y-0.5">
              <span className="block text-sm font-medium text-foreground">
                {isDragging ? dragTitle : title}
              </span>
              {subtitle && (
                <span className="block text-xs text-default-500">
                  {subtitle}
                </span>
              )}
            </span>
          </span>
        ) : (
          <>
            <span
              className={cn(
                'flex size-11 items-center justify-center rounded-2xl transition-colors',
                iconBadgeClass
              )}
            >
              {multiple ? (
                <ImagePlus className="size-5" aria-hidden="true" />
              ) : (
                <Upload className="size-5" aria-hidden="true" />
              )}
            </span>
            <span className="space-y-1">
              <span className="block text-sm font-medium text-foreground">
                {isDragging ? dragTitle : title}
              </span>
              {subtitle && (
                <span className="block text-xs text-default-500">
                  {subtitle}
                </span>
              )}
            </span>
          </>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple={multiple}
        onChange={handleFileChange}
        className="hidden"
      />
    </>
  )
}
