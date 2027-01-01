'use client'

import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { KunLoading } from '~/components/kun/Loading'
import { KunImageUploader } from '~/components/kun/cropper/KunImageUploader'
import { BANNER_EDIT_LIMITS } from '~/components/kun/cropper/geometry'
import { renderWholeImage } from '~/components/kun/cropper/render'
import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { cn } from '~/utils/cn'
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
}

const reportFailure = (error: unknown) =>
  toast.error(error instanceof Error ? error.message : '操作失败, 请重试')

const NewScreenshotImage = ({ image, alt }: { image: Blob; alt: string }) => {
  const [url, setUrl] = useState('')

  useEffect(() => {
    const objectUrl = URL.createObjectURL(image)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [image])

  return url ? (
    <img src={url} alt={alt} className="object-contain size-full" />
  ) : null
}

const ITEM_CLASS =
  'relative overflow-hidden rounded-lg bg-default-100 aspect-video'

// 重写页的游戏截图, 已有游戏改截图的唯一入口 (作品页只展示)。这里的添加与删除都只是记下来,
// 点「提交」之后才生效: 要删的留在原位、标出来, 可以撤销; 新添的排在现有的后面
export const RewriteGameScreenshots = ({ existing, controller }: Props) => {
  const { changes } = controller
  // 在途的添加数, 只用来显示占位
  const [adding, setAdding] = useState(0)

  const handleAdd = async (dataUrl: string) => {
    setAdding((count) => count + 1)
    try {
      await controller.add(dataUrl)
    } catch (error) {
      reportFailure(error)
    } finally {
      setAdding((count) => count - 1)
    }
  }

  const total = countRewriteScreenshots(existing.length, changes)

  return (
    <div className="space-y-2">
      <h2 className="text-xl">游戏截图</h2>
      <p className="text-sm text-default-500">
        一次添加一张, 至多 {GAME_SCREENSHOT_LIMIT} 张, 图片整张保存、不裁剪
        (超过 1920 × 1080 的会等比缩小);
        按添加的先后显示在游戏页面的「游戏截图」里。这里的添加与删除在点「提交」之后才生效
      </p>

      {/* 选图入口排在列表上面, 理由同建档页 (components/edit/create/GameScreenshots.tsx) */}
      {total < GAME_SCREENSHOT_LIMIT ? (
        <KunImageUploader
          onImageSelect={(dataUrl) => void handleAdd(dataUrl)}
        />
      ) : (
        <p className="text-sm text-default-500">
          已经有 {GAME_SCREENSHOT_LIMIT} 张截图, 删除几张之后才能继续添加
        </p>
      )}

      {(existing.length > 0 || changes.added.length > 0 || adding > 0) && (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {existing.map((screenshot, index) => {
            const isRemoved = changes.removeIds.includes(screenshot.id)
            return (
              <li key={screenshot.id} className={ITEM_CLASS}>
                <img
                  src={screenshot.url}
                  alt={`游戏截图 ${index + 1}`}
                  loading="lazy"
                  decoding="async"
                  className={cn(
                    'object-contain size-full',
                    isRemoved && 'opacity-30'
                  )}
                />
                {isRemoved && (
                  <Chip
                    color="danger"
                    size="sm"
                    className="absolute z-10 left-2 top-2"
                  >
                    提交后删除
                  </Chip>
                )}
                {isRemoved ? (
                  <KunButton
                    variant="solid"
                    size="sm"
                    className="absolute z-10 right-2 top-2"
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
                    variant="solid"
                    size="sm"
                    className="absolute z-10 right-2 top-2"
                    onPress={() => void controller.markRemoved(screenshot.id)}
                  >
                    删除
                  </KunButton>
                )}
              </li>
            )
          })}
          {changes.added.map((item, index) => (
            <li key={`new-${item.key}`} className={ITEM_CLASS}>
              <NewScreenshotImage
                image={item.image}
                alt={`新添加的游戏截图 ${index + 1}`}
              />
              <Chip
                color="success"
                size="sm"
                className="absolute z-10 left-2 top-2"
              >
                提交后上传
              </Chip>
              <KunButton
                color="danger"
                variant="solid"
                size="sm"
                className="absolute z-10 right-2 top-2"
                onPress={() => void controller.dropAdded(item.key)}
              >
                移除
              </KunButton>
            </li>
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
