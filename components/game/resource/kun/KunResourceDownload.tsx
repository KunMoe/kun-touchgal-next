'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { User } from '~/components/ui/User'
import { KunButton } from '~/components/ui/Button'
import { ChevronDown, ChevronUp, Download } from 'lucide-react'
import { KunRichText } from '~/components/kun/rich-text/KunRichText'
import { KunTimeAgo } from '~/components/kun/TimeAgo'
import { KunResourceDownloadCard } from './KunDownloadCard'
import Link from 'next/link'
import { cn } from '~/utils/cn'
import { kunCjkIndentClass } from '~/utils/kunCjkIndent'
import type { KunMoyuRenderedResource } from '~/types/api/kun/moyu-moe'

interface Props {
  resource: KunMoyuRenderedResource
}

const COLLAPSED_HEIGHT_PX = 96

export const KunResourceDownload = ({ resource }: Props) => {
  const [showLinks, setShowLinks] = useState(false)
  const [isNoteExpanded, setIsNoteExpanded] = useState(false)
  const [isNoteOverflowing, setIsNoteOverflowing] = useState(false)
  const noteContentRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = noteContentRef.current
    if (element) {
      if (element.scrollHeight > COLLAPSED_HEIGHT_PX) {
        setIsNoteOverflowing(true)
      } else {
        setIsNoteOverflowing(false)
      }
    }
  }, [resource.noteHtml])

  return (
    <div className="space-y-3">
      {resource.name && !resource.noteHtml && (
        <h3 className={cn('font-medium', kunCjkIndentClass(resource.name))}>
          {resource.name}
        </h3>
      )}

      {resource.noteHtml ? (
        <div className="w-full">
          <div className="flex flex-col gap-1">
            <h3 className={cn('font-medium', kunCjkIndentClass(resource.name))}>
              {resource.name ? resource.name : '资源备注'}
            </h3>
            <p className="text-sm text-default-500">
              该补丁资源最后更新于 <KunTimeAgo date={resource.updated_at} />
            </p>
          </div>

          <div className="relative mt-2">
            <KunRichText
              ref={noteContentRef}
              html={resource.noteHtml}
              className="max-w-none overflow-hidden transition-all duration-300 ease-in-out"
              style={{
                maxHeight: isNoteExpanded ? '' : `${COLLAPSED_HEIGHT_PX}px`
              }}
            />

            {isNoteOverflowing && !isNoteExpanded && (
              <div className="absolute bottom-0 left-0 w-full h-12 bg-gradient-to-t from-content1 to-transparent" />
            )}
          </div>

          {isNoteOverflowing && (
            <KunButton
              variant="light"
              color="primary"
              className="px-2 py-1 mt-1 text-sm"
              onPress={() => setIsNoteExpanded(!isNoteExpanded)}
            >
              {isNoteExpanded ? (
                <>
                  <ChevronUp className="mr-1 size-4" />
                  收起备注
                </>
              ) : (
                <>
                  <ChevronDown className="mr-1 size-4" />
                  展开全部备注
                </>
              )}
            </KunButton>
          )}
        </div>
      ) : null}

      <div className="flex justify-between">
        <Link target="_blank" href={resource.publisher.web_url}>
          <User
            name={resource.publisher.name}
            description={resource.publisher.name}
            avatarProps={{
              showFallback: true,
              src: resource.publisher.avatar_url,
              name: resource.publisher.name.charAt(0).toUpperCase()
            }}
          />
        </Link>

        <div className="flex gap-2">
          <KunButton
            color="primary"
            variant="flat"
            isIconOnly
            aria-label={`下载 Galgame 补丁资源`}
            onPress={() => setShowLinks((v) => !v)}
          >
            <Download className="size-4" />
          </KunButton>
        </div>
      </div>

      {showLinks && <KunResourceDownloadCard resource={resource} />}
    </div>
  )
}
