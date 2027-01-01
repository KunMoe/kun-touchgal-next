'use client'

import { ZoomIn } from 'lucide-react'
import { KunLoading } from '~/components/kun/Loading'
import { cn } from '~/utils/cn'
import { screenshotQuotaTone } from './editMediaUtils'
import type { ReactNode } from 'react'

export type MediaFrameTone = 'default' | 'success' | 'danger'

interface MediaFrameCardProps {
  src: string
  alt: string
  tone?: MediaFrameTone
  isDimmed?: boolean
  badge?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  onPreview?: () => void
  previewLabel?: string
  lazy?: boolean
}

const CARD_TONE_CLASS: Record<MediaFrameTone, string> = {
  default: 'border-default-200/90 hover:border-default-300',
  success: 'border-success/50 ring-1 ring-success/20',
  danger: 'border-danger-300/80 dark:border-danger-500/40'
}

// 统一的 16:9 媒体预览卡: 上方为纯净图片视口 (支持点击开灯箱, 不把大块操作钮糊在画作上),
// 下方为信息与操作栏, 保证亮暗主题对比度与移动端触控体验
export const MediaFrameCard = ({
  src,
  alt,
  tone = 'default',
  isDimmed = false,
  badge,
  meta,
  actions,
  onPreview,
  previewLabel,
  lazy = false
}: MediaFrameCardProps) => {
  const imageNode = src ? (
    <img
      src={src}
      alt={alt}
      loading={lazy ? 'lazy' : undefined}
      decoding="async"
      className={cn(
        'size-full object-contain transition-opacity',
        isDimmed && 'opacity-35 saturate-50'
      )}
    />
  ) : (
    <div className="flex size-full items-center justify-center text-xs text-default-500">
      正在加载预览
    </div>
  )

  return (
    <div
      className={cn(
        'group flex flex-col overflow-hidden rounded-xl border bg-content1 transition-colors',
        CARD_TONE_CLASS[tone]
      )}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-default-100">
        {onPreview && src ? (
          <button
            type="button"
            onClick={onPreview}
            aria-label={previewLabel ?? `查看大图: ${alt}`}
            className="relative block size-full cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
          >
            {imageNode}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-xs font-medium text-white opacity-0 transition-opacity backdrop-blur-sm group-hover:opacity-100 group-focus-within:opacity-100"
            >
              <ZoomIn className="size-3.5" />
              <span>查看大图</span>
            </span>
          </button>
        ) : (
          imageNode
        )}

        {badge && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10">
            {badge}
          </div>
        )}
      </div>

      {(meta || actions) && (
        <div className="flex min-h-11 items-center justify-between gap-2 border-t border-default-200/70 bg-content1 px-3 py-1.5">
          <div className="min-w-0 flex-1 text-xs text-default-500">{meta}</div>
          {actions && (
            <div className="flex shrink-0 items-center gap-1">{actions}</div>
          )}
        </div>
      )}
    </div>
  )
}

export const MediaOverlayPill = ({
  tone = 'neutral',
  children
}: {
  tone?: 'neutral' | 'success' | 'danger'
  children: ReactNode
}) => {
  const toneClass =
    tone === 'success'
      ? 'bg-success text-success-foreground'
      : tone === 'danger'
        ? 'bg-danger text-danger-foreground'
        : 'bg-black/70 text-white backdrop-blur-sm'

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium shadow-xs',
        toneClass
      )}
    >
      {children}
    </span>
  )
}

export const MediaProcessingCard = ({ count }: { count: number }) => (
  <div className="flex flex-col overflow-hidden rounded-xl border border-dashed border-primary/40 bg-content1">
    <div className="flex aspect-video w-full items-center justify-center bg-default-100/70 text-sm text-default-500">
      <KunLoading
        hint={count > 1 ? `正在处理 ${count} 张图片` : '正在处理图片'}
      />
    </div>
    <div className="flex min-h-11 items-center justify-between border-t border-default-200/70 px-3 py-1.5 text-xs text-default-500">
      <span>正在编码压缩…</span>
    </div>
  </div>
)

export const ScreenshotQuotaMeter = ({
  count,
  limit
}: {
  count: number
  limit: number
}) => {
  const tone = screenshotQuotaTone(count, limit)
  const percent = Math.min(100, Math.max(0, (count / limit) * 100))

  const barClass =
    tone === 'full'
      ? 'bg-warning-500'
      : tone === 'near'
        ? 'bg-warning-500'
        : 'bg-primary'

  const textClass =
    tone === 'full'
      ? 'text-warning-600 dark:text-warning-500'
      : 'text-default-500'

  return (
    <div className="flex shrink-0 items-center gap-2.5">
      <span className={cn('text-xs font-medium tabular-nums', textClass)}>
        {count} / {limit}
      </span>
      <div
        aria-hidden="true"
        className="h-1.5 w-16 overflow-hidden rounded-full bg-default-200/80"
      >
        <div
          className={cn(
            'h-full rounded-full transition-all duration-300',
            barClass
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}
