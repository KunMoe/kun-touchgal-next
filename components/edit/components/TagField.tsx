'use client'

import { useEffect, useState } from 'react'
import { Chip } from '~/components/ui/Chip'
import { Textarea } from '~/components/ui/Textarea'
import { Undo2, X } from 'lucide-react'
import { cn } from '~/utils/cn'
import {
  normalizeStringArray,
  parseCommaSeparatedStringArray
} from '~/utils/normalizeStringArray'
import {
  collectExternalTerms,
  externalTermsFromFields,
  removeExternalTerm
} from '~/utils/externalSource'
import { EXTERNAL_SOURCE_META } from '~/constants/externalSource'
import type { KunFormUpdate, GameFormDataShape } from '~/components/edit/types'

// 游戏现有的标签。按 id 标记移除, 不进文本框: 名字经逗号文本往返会被拆开
// (名字里可以有逗号), 提交时就成了「删掉原标签、新建几个碎片」
interface ExistingTags {
  tags: { id: number; name: string }[]
  removeTagIds: number[]
  onToggleRemove: (id: number) => void
}

interface Props {
  data: GameFormDataShape
  update: KunFormUpdate<GameFormDataShape>
  errors?: string
  // 只有重写页传: 建档时游戏还没有标签
  existing?: ExistingTags
}

export const TagField = ({ data, update, errors, existing }: Props) => {
  // 与提交后入库的是同一份: 一个 chip 就是一个会被关联的标签
  const externalTags = collectExternalTerms(externalTermsFromFields(data)).tags
  const [manualTagInput, setManualTagInput] = useState(() =>
    normalizeStringArray(data.tag).join(',')
  )

  useEffect(() => {
    const normalizedTags = normalizeStringArray(data.tag)
    const currentInputTags = parseCommaSeparatedStringArray(manualTagInput)

    if (normalizedTags.join(',') !== currentInputTags.join(',')) {
      setManualTagInput(normalizedTags.join(','))
    }
  }, [data.tag, manualTagInput])

  const removedIds = new Set(existing?.removeTagIds)

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-foreground">游戏标签</h2>
          <span className="text-xs text-default-500">可选</span>
        </div>
        {errors && <p className="text-xs text-danger-500">{errors}</p>}
      </div>

      {existing && existing.tags.length > 0 && (
        <div className="space-y-2.5 rounded-xl border border-default-200/80 bg-default-50/40 p-3.5 dark:bg-default-100/20">
          <p className="text-xs text-default-500">
            现有标签 ({existing.tags.length})
            {removedIds.size > 0 && (
              <span className="ml-1.5 font-medium text-danger-500">
                已标记移除 {removedIds.size}
              </span>
            )}
          </p>
          {/* 存量最多的游戏有 165 个标签, 限高滚动 */}
          <ul
            role="list"
            className="flex flex-wrap gap-2 overflow-y-auto max-h-48 pr-1"
          >
            {existing.tags.map((tag) => {
              const removed = removedIds.has(tag.id)
              return (
                <li key={tag.id}>
                  <button
                    type="button"
                    aria-pressed={removed}
                    aria-label={`移除标签 ${tag.name}`}
                    onClick={() => existing.onToggleRemove(tag.id)}
                    className={cn(
                      'inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs transition-colors',
                      'outline-offset-2 focus-visible:outline-2 focus-visible:outline-focus',
                      removed
                        ? 'border-danger-300 bg-danger-50/60 text-danger-500 dark:border-danger-500/40 dark:bg-danger-500/10'
                        : 'border-transparent bg-default/40 text-default-700 hover:bg-default/60'
                    )}
                  >
                    <span className={cn(removed && 'line-through')}>
                      {tag.name}
                    </span>
                    {removed ? (
                      <Undo2 aria-hidden="true" className="size-3.5" />
                    ) : (
                      <X aria-hidden="true" className="size-3.5" />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {externalTags.length > 0 && (
        <div className="space-y-2.5 rounded-xl border border-default-200/80 bg-default-50/40 p-3.5 dark:bg-default-100/20">
          <p className="text-xs text-default-500">
            外部数据源标签 ({externalTags.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {externalTags.map((entry) => (
              <Chip
                key={`${entry.source}-${entry.name}`}
                variant="flat"
                size="sm"
                color={EXTERNAL_SOURCE_META[entry.source].color}
                onClose={() =>
                  update((prev) => removeExternalTerm(prev, 'tag', entry.name))
                }
              >
                {entry.name}
                <span className="ml-1 opacity-75">
                  ({EXTERNAL_SOURCE_META[entry.source].label})
                </span>
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">手动添加标签</p>
        <Textarea
          aria-label="手动添加标签"
          placeholder="使用英语逗号 ( , ) 分隔多个标签"
          value={manualTagInput}
          onChange={(e) => {
            const input = e.target.value
            setManualTagInput(input)
            update({ tag: parseCommaSeparatedStringArray(input) })
          }}
          className="w-full"
          minRows={3}
        />
      </div>
    </div>
  )
}
