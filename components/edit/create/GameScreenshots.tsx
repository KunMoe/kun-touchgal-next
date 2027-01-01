'use client'

import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { KunLoading } from '~/components/kun/Loading'
import { KunImageUploader } from '~/components/kun/cropper/KunImageUploader'
import { BANNER_EDIT_LIMITS } from '~/components/kun/cropper/geometry'
import { renderWholeImage } from '~/components/kun/cropper/render'
import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { readScreenshotDraft, writeScreenshotDraft } from './screenshotDraft'

interface DraftItem {
  // 只给 React 当 key: 草稿里的图片没有别的身份
  key: number
  image: Blob
}

const ScreenshotPreview = ({
  image,
  index,
  onRemove
}: {
  image: Blob
  index: number
  onRemove: () => void
}) => {
  const [url, setUrl] = useState('')

  useEffect(() => {
    const objectUrl = URL.createObjectURL(image)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [image])

  return (
    <li className="relative overflow-hidden rounded-lg bg-default-100 aspect-video">
      {url && (
        <img
          src={url}
          alt={`游戏图片 ${index + 1}`}
          className="object-contain size-full"
        />
      )}
      <KunButton
        color="danger"
        variant="solid"
        size="sm"
        className="absolute z-10 right-2 top-2"
        onPress={onRemove}
      >
        移除
      </KunButton>
    </li>
  )
}

// 建档页的游戏截图: 选好的图片先存在本地, 游戏建成之后才逐张上传 (PublishButton.tsx)。
// 不随建档请求一起发: 那个请求已经带着封面与原图, proxy 把请求体截断在 10 MiB。
// 这里不开裁剪 / 打码弹窗: 选好即整张加入, 只在浏览器里编码一次 (render.ts 的 renderWholeImage)
export const GameScreenshots = () => {
  const [items, setItems] = useState<DraftItem[]>([])
  // 在途的添加数, 只用来显示占位
  const [adding, setAdding] = useState(0)
  const nextKeyRef = useRef(0)
  // 已经写进本地的那一份。增删排成一条队列, 各自以它为基础, 不以渲染时的 items 为基础: 没有弹窗挡着,
  // 上一张还在编码时就能再拖进下一张 (按住 Ctrl + V 是连着粘贴), 各算各的会互相覆盖, 也数不准张数
  const savedRef = useRef<DraftItem[]>([])
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const images = await readScreenshotDraft()
      if (!cancelled) {
        const loaded = images.map((image) => ({
          key: nextKeyRef.current++,
          image
        }))
        savedRef.current = loaded
        setItems(loaded)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  // 先写本地再改界面: 没写进去的不显示, 否则提交时读到的草稿里没有它
  const enqueue = (
    change: (current: DraftItem[]) => Promise<DraftItem[]> | DraftItem[]
  ) => {
    const step = queueRef.current.then(async () => {
      const next = await change(savedRef.current)
      try {
        await writeScreenshotDraft(next.map((item) => item.image))
      } catch (error) {
        throw new Error('截图保存失败, 请重试', { cause: error })
      }
      savedRef.current = next
      setItems(next)
    })
    // 失败的一步由发起它的那一处提示, 不连累排在后面的
    queueRef.current = step.catch(() => undefined)
    return step
  }

  const handleAdd = async (dataUrl: string) => {
    setAdding((count) => count + 1)
    try {
      await enqueue(async (current) => {
        if (current.length >= GAME_SCREENSHOT_LIMIT) {
          throw new Error(`至多添加 ${GAME_SCREENSHOT_LIMIT} 张截图`)
        }
        const image = await renderWholeImage(dataUrl, BANNER_EDIT_LIMITS)
        return [...current, { key: nextKeyRef.current++, image }]
      })
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : '截图添加失败, 请重试'
      )
    } finally {
      setAdding((count) => count - 1)
    }
  }

  const handleRemove = async (key: number) => {
    try {
      await enqueue((current) => current.filter((item) => item.key !== key))
    } catch {
      toast.error('截图移除失败, 请重试')
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-foreground">游戏图片</h2>
          <span className="text-xs text-default-500">可选</span>
        </div>
        <span className="text-xs font-medium text-default-500">
          {items.length} / {GAME_SCREENSHOT_LIMIT}
        </span>
      </div>

      {/* 选图入口排在列表上面: 列表往下长, 入口不动。排在下面的话每添一行它就被顶下去,
          鼠标不再停在它上面, 接着按的 Ctrl + V 没有人收 */}
      {items.length < GAME_SCREENSHOT_LIMIT && (
        <KunImageUploader
          onImageSelect={(dataUrl) => void handleAdd(dataUrl)}
        />
      )}

      {(items.length > 0 || adding > 0) && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item, index) => (
            <ScreenshotPreview
              key={item.key}
              image={item.image}
              index={index}
              onRemove={() => void handleRemove(item.key)}
            />
          ))}
          {adding > 0 && (
            <li className="rounded-lg bg-default-100 aspect-video text-sm text-default-500">
              <KunLoading hint="正在处理图片" />
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
