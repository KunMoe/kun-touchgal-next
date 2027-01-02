'use client'

import { useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Info, Trash2, Undo2 } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { KunImageUploader } from '~/components/kun/cropper/KunImageUploader'
import { BANNER_EDIT_LIMITS } from '~/components/kun/cropper/geometry'
import { renderWholeImage } from '~/components/kun/cropper/render'
import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { gameScreenshotThumbUrl } from '~/utils/imageVariant'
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
  NO_REWRITE_SCREENSHOT_CHANGES,
  countRewriteScreenshots
} from './screenshotChanges'
import type { RewriteScreenshotChanges } from './screenshotChanges'
import type { GameScreenshot } from '~/types/api/game'

// 重写页还没提交的截图改动, 由表单 (RewriteGame.tsx) 持有: 它要据此提醒「有没保存的修改」,
// 并在 PUT /api/edit 成功之后把改动发出去 (screenshotChanges.ts 的 applyRewriteScreenshotChanges)。
// 与建档页一样不开裁剪 / 打码弹窗, 选好即整张编码 (render.ts 的 renderWholeImage)。没有弹窗挡着,
// 上一张还在编码时就能再来一张 (按住 Ctrl + V 是连着粘贴), 所以每一处改动排成一条队列、以队列里
// 最新的那一份为基础, 不以渲染时的那一份为基础: 各算各的会互相覆盖, 也数不准张数
export const useRewriteScreenshotChanges = (existingCount: number) => {
  const [changes, setChanges] = useState(NO_REWRITE_SCREENSHOT_CHANGES)
  const latestRef = useRef(NO_REWRITE_SCREENSHOT_CHANGES)
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  const nextKeyRef = useRef(0)

  const enqueue = (
    change: (
      current: RewriteScreenshotChanges
    ) => Promise<RewriteScreenshotChanges> | RewriteScreenshotChanges
  ) => {
    const step = queueRef.current.then(async () => {
      const next = await change(latestRef.current)
      latestRef.current = next
      setChanges(next)
    })
    // 失败的一步由发起它的那一处提示, 不连累排在后面的
    queueRef.current = step.catch(() => undefined)
    return step
  }

  const assertRoom = (current: RewriteScreenshotChanges) => {
    if (
      countRewriteScreenshots(existingCount, current) >= GAME_SCREENSHOT_LIMIT
    ) {
      throw new Error(`一个游戏最多 ${GAME_SCREENSHOT_LIMIT} 张截图`)
    }
  }

  return {
    changes,
    // 放满了、图片解不开或压不进体积预算时抛错
    add: (dataUrl: string) =>
      enqueue(async (current) => {
        assertRoom(current)
        const image = await renderWholeImage(dataUrl, BANNER_EDIT_LIMITS)
        return {
          ...current,
          added: [...current.added, { key: nextKeyRef.current++, image }]
        }
      }),
    dropAdded: (key: number) =>
      enqueue((current) => ({
        ...current,
        added: current.added.filter((item) => item.key !== key)
      })),
    markRemoved: (id: number) =>
      enqueue((current) => ({
        ...current,
        removeIds: current.removeIds.includes(id)
          ? current.removeIds
          : [...current.removeIds, id]
      })),
    // 撤销删除会多占一张的名额, 放满了时抛错
    restore: (id: number) =>
      enqueue((current) => {
        assertRoom(current)
        return {
          ...current,
          removeIds: current.removeIds.filter((item) => item !== id)
        }
      }),
    // 当前队列最新状态下的总张数, 供批量选图同步估算剩余名额
    count: () => countRewriteScreenshots(existingCount, latestRef.current),
    // 提交时取这一份: 刚选的图可能还在编码, 等队列走完
    settle: async () => {
      await queueRef.current
      return latestRef.current
    }
  }
}

type Controller = ReturnType<typeof useRewriteScreenshotChanges>

interface Props {
  // 页面读库得到的现有截图, 按 id 升序
  existing: GameScreenshot[]
  controller: Controller
  // 提交在途: 改动已经取走去发, 这期间再添再删的进不了这一次提交
  isLocked: boolean
}

const reportFailure = (error: unknown) =>
  toast.error(error instanceof Error ? error.message : '操作失败, 请重试')

// 重写页的游戏截图, 已有游戏改截图的唯一入口 (作品页只展示)。这里的添加与删除都只是记下来,
// 点「提交」之后才生效: 要删的留在原位、标出来, 可以撤销; 新添的排在现有的后面
export const RewriteGameScreenshots = ({
  existing,
  controller,
  isLocked
}: Props) => {
  const { changes } = controller
  // 在途的添加数, 用于显示占位与批量选图的名额预估
  const [adding, setAdding] = useState(0)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const addingRef = useRef(0)

  const addedBlobs = useMemo(
    () => changes.added.map((item) => item.image),
    [changes.added]
  )
  const addedUrls = useBlobObjectUrls(addedBlobs)

  // 现有截图灯箱用原图地址 (screenshot.url), 新添截图用本地 object URL, 合并为同一组轮播
  const lightboxSlides = useMemo(
    () => [
      ...existing.map((screenshot) => ({ src: screenshot.url })),
      ...changes.added
        .map((item) => addedUrls.get(item.image) ?? '')
        .filter(Boolean)
        .map((src) => ({ src }))
    ],
    [existing, changes.added, addedUrls]
  )

  const total = countRewriteScreenshots(existing.length, changes)
  const remaining = Math.max(0, GAME_SCREENSHOT_LIMIT - total)

  const handleAddOne = async (dataUrl: string) => {
    addingRef.current += 1
    setAdding(addingRef.current)
    try {
      await controller.add(dataUrl)
    } catch (error) {
      reportFailure(error)
    } finally {
      addingRef.current = Math.max(0, addingRef.current - 1)
      setAdding(addingRef.current)
    }
  }

  const handleAddBatch = (dataUrls: string[]) => {
    const occupied = controller.count() + addingRef.current
    const { acceptedCount, droppedCount } = planScreenshotBatch(
      dataUrls.length,
      occupied,
      GAME_SCREENSHOT_LIMIT
    )
    if (acceptedCount === 0) {
      toast.error(`一个游戏最多 ${GAME_SCREENSHOT_LIMIT} 张截图`)
      return
    }
    if (droppedCount > 0) {
      toast(`最多还可添加 ${acceptedCount} 张，已忽略多余的 ${droppedCount} 张`)
    }
    for (const dataUrl of dataUrls.slice(0, acceptedCount)) {
      void handleAddOne(dataUrl)
    }
  }

  const openPreview = (src: string) => {
    const idx = lightboxSlides.findIndex((slide) => slide.src === src)
    if (idx !== -1) {
      setLightboxIndex(idx)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold text-foreground">游戏图片</h2>
          <span className="text-xs text-default-500">可选</span>
          {changes.added.length > 0 && (
            <Chip size="sm" variant="flat" color="success">
              +{changes.added.length} 待上传
            </Chip>
          )}
          {changes.removeIds.length > 0 && (
            <Chip size="sm" variant="flat" color="danger">
              -{changes.removeIds.length} 待删除
            </Chip>
          )}
        </div>

        <ScreenshotQuotaMeter count={total} limit={GAME_SCREENSHOT_LIMIT} />
      </div>

      {/* 选图入口排在列表上面且高度恒定, 理由同建档页 (components/edit/create/GameScreenshots.tsx) */}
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
            张游戏图片上限，标记删除或移除图片后可继续添加
          </span>
        </div>
      )}

      {(existing.length > 0 || changes.added.length > 0 || adding > 0) && (
        <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {existing.map((screenshot, index) => {
            const isRemoved = changes.removeIds.includes(screenshot.id)
            return (
              <li key={screenshot.id}>
                <MediaFrameCard
                  src={gameScreenshotThumbUrl(screenshot.url)}
                  alt={`游戏图片 ${index + 1}`}
                  lazy
                  tone={isRemoved ? 'danger' : 'default'}
                  isDimmed={isRemoved}
                  badge={
                    isRemoved ? (
                      <MediaOverlayPill tone="danger">
                        提交后删除
                      </MediaOverlayPill>
                    ) : (
                      <MediaOverlayPill>#{index + 1}</MediaOverlayPill>
                    )
                  }
                  onPreview={() => openPreview(screenshot.url)}
                  meta={
                    <span
                      className={
                        isRemoved
                          ? 'truncate block line-through'
                          : 'truncate block'
                      }
                    >
                      {isRemoved ? '已标记删除' : '现有图片'}
                    </span>
                  }
                  actions={
                    isRemoved ? (
                      <KunButton
                        variant="flat"
                        size="sm"
                        startContent={
                          <Undo2 className="size-3.5" aria-hidden="true" />
                        }
                        isDisabled={isLocked}
                        onPress={() =>
                          void controller
                            .restore(screenshot.id)
                            .catch(reportFailure)
                        }
                      >
                        撤销
                      </KunButton>
                    ) : (
                      <KunButton
                        color="danger"
                        variant="flat"
                        size="sm"
                        startContent={
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        }
                        isDisabled={isLocked}
                        onPress={() =>
                          void controller.markRemoved(screenshot.id)
                        }
                      >
                        删除
                      </KunButton>
                    )
                  }
                />
              </li>
            )
          })}

          {changes.added.map((item, index) => {
            const url = addedUrls.get(item.image) ?? ''
            return (
              <li key={`new-${item.key}`}>
                <MediaFrameCard
                  src={url}
                  alt={`新添加的游戏图片 ${index + 1}`}
                  tone="success"
                  badge={
                    <MediaOverlayPill tone="success">
                      提交后上传
                    </MediaOverlayPill>
                  }
                  onPreview={url ? () => openPreview(url) : undefined}
                  meta={
                    <span className="truncate block font-medium text-foreground">
                      新添 · {formatMediaBytes(item.image.size)}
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
                      onPress={() => {
                        setLightboxIndex(null)
                        void controller.dropAdded(item.key)
                      }}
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
