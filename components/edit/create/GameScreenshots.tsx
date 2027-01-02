'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Info, Trash2 } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { KunImageUploader } from '~/components/kun/cropper/KunImageUploader'
import { BANNER_EDIT_LIMITS } from '~/components/kun/cropper/geometry'
import { renderWholeImage } from '~/components/kun/cropper/render'
import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { EditImageLightbox } from '../components/EditImageLightbox'
import {
  MediaFrameCard,
  MediaOverlayPill,
  MediaProcessingCard,
  ScreenshotQuotaMeter
} from '../components/MediaFrameCard'
import {
  formatMediaBytes,
  planScreenshotBatch
} from '../components/editMediaUtils'
import { useBlobObjectUrls } from '../components/useBlobObjectUrls'
import {
  queueScreenshotDraftStep,
  readScreenshotDraft,
  writeScreenshotDraft
} from './screenshotDraft'

interface DraftItem {
  // 只给 React 当 key: 草稿里的图片没有别的身份
  key: number
  image: Blob
}

interface Props {
  // 发布在途 (PublishButton.tsx): 草稿已经取走去上传, 这期间不收增删, 收了也进不了这个游戏
  isLocked: boolean
}

// 建档页的游戏截图: 选好的图片先存在本地, 游戏建成之后才逐张上传 (PublishButton.tsx)。
// 不随建档请求一起发: 那个请求已经带着封面与原图, proxy 把请求体截断在 10 MiB。
// 这里不开裁剪 / 打码弹窗: 选好即整张加入, 只在浏览器里编码一次 (render.ts 的 renderWholeImage)
export const GameScreenshots = ({ isLocked }: Props) => {
  const [items, setItems] = useState<DraftItem[]>([])
  // 在途的添加数, 用于显示占位与批量选图的名额预估
  const [adding, setAdding] = useState(0)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const addingRef = useRef(0)
  const nextKeyRef = useRef(0)
  // 已经写进本地的那一份。增删排成一条队列 (screenshotDraft.ts, 提交与清草稿也排在上面), 各自以它为
  // 基础, 不以渲染时的 items 为基础: 没有弹窗挡着, 上一张还在编码时就能再拖进下一张 (按住 Ctrl + V 是
  // 连着粘贴), 各算各的会互相覆盖, 也数不准张数
  const savedRef = useRef<DraftItem[]>([])

  const blobs = useMemo(() => items.map((item) => item.image), [items])
  const blobUrls = useBlobObjectUrls(blobs)
  const lightboxSlides = useMemo(
    () =>
      items
        .map((item) => blobUrls.get(item.image) ?? '')
        .filter(Boolean)
        .map((src) => ({ src })),
    [items, blobUrls]
  )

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
  ) =>
    queueScreenshotDraftStep(async () => {
      const next = await change(savedRef.current)
      try {
        await writeScreenshotDraft(next.map((item) => item.image))
      } catch (error) {
        throw new Error('截图保存失败, 请重试', { cause: error })
      }
      savedRef.current = next
      setItems(next)
    })

  const handleAddOne = async (dataUrl: string) => {
    addingRef.current += 1
    setAdding(addingRef.current)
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
      addingRef.current = Math.max(0, addingRef.current - 1)
      setAdding(addingRef.current)
    }
  }

  const handleAddBatch = (dataUrls: string[]) => {
    const occupied = savedRef.current.length + addingRef.current
    const { acceptedCount, droppedCount } = planScreenshotBatch(
      dataUrls.length,
      occupied,
      GAME_SCREENSHOT_LIMIT
    )
    if (acceptedCount === 0) {
      toast.error(`至多添加 ${GAME_SCREENSHOT_LIMIT} 张截图`)
      return
    }
    if (droppedCount > 0) {
      toast(`最多还可添加 ${acceptedCount} 张，已忽略多余的 ${droppedCount} 张`)
    }
    for (const dataUrl of dataUrls.slice(0, acceptedCount)) {
      void handleAddOne(dataUrl)
    }
  }

  const handleRemove = async (key: number) => {
    try {
      setLightboxIndex(null)
      await enqueue((current) => current.filter((item) => item.key !== key))
    } catch {
      toast.error('截图移除失败, 请重试')
    }
  }

  const openPreview = (url: string) => {
    const idx = lightboxSlides.findIndex((slide) => slide.src === url)
    if (idx !== -1) {
      setLightboxIndex(idx)
    }
  }

  const remaining = Math.max(0, GAME_SCREENSHOT_LIMIT - items.length)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">
              游戏图片
            </h2>
            <span className="text-xs text-default-500">可选</span>
          </div>
          <p className="text-xs text-default-500">
            直接原图上传（不裁剪），长边上限 3840px，将在作品页按当前顺序展示
          </p>
        </div>

        <ScreenshotQuotaMeter
          count={items.length}
          limit={GAME_SCREENSHOT_LIMIT}
        />
      </div>

      {/* 选图入口排在列表上面且高度恒定: 列表往下长时入口不动, 连续悬停按 Ctrl + V 鼠标始终留在上面 */}
      {remaining > 0 ? (
        <KunImageUploader
          multiple
          compact
          isDisabled={isLocked}
          onImagesSelect={handleAddBatch}
          title="选择、拖放或悬停 Ctrl + V 粘贴游戏图片"
          subtitle={`支持一次选择或拖入多张 · 还可添加 ${remaining} 张`}
          dragTitle="松开鼠标即可批量导入游戏图片"
        />
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-default-200/80 bg-default-50/60 px-3.5 py-2.5 text-xs text-default-600 dark:bg-default-100/20">
          <Info
            className="size-4 shrink-0 text-warning-500"
            aria-hidden="true"
          />
          <span>
            已达到 {GAME_SCREENSHOT_LIMIT}{' '}
            张游戏图片上限，移除已有图片后可继续添加
          </span>
        </div>
      )}

      {(items.length > 0 || adding > 0) && (
        <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item, index) => {
            const url = blobUrls.get(item.image) ?? ''
            return (
              <li key={item.key}>
                <MediaFrameCard
                  src={url}
                  alt={`游戏图片 ${index + 1}`}
                  badge={<MediaOverlayPill>#{index + 1}</MediaOverlayPill>}
                  onPreview={url ? () => openPreview(url) : undefined}
                  meta={
                    <span className="truncate block">
                      本地草稿 · {formatMediaBytes(item.image.size)}
                    </span>
                  }
                  actions={
                    <KunButton
                      color="danger"
                      variant="flat"
                      size="sm"
                      startContent={
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      }
                      isDisabled={isLocked}
                      onPress={() => void handleRemove(item.key)}
                    >
                      移除
                    </KunButton>
                  }
                />
              </li>
            )
          })}
          {adding > 0 && (
            <li>
              <MediaProcessingCard count={adding} />
            </li>
          )}
        </ul>
      )}

      <EditImageLightbox
        slides={lightboxSlides}
        index={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  )
}
