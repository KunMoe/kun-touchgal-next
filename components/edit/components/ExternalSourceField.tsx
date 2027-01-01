'use client'

import { Download, ExternalLink } from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import { KunLinkButton } from '~/components/ui/LinkButton'
import { Input } from '~/components/ui/Input'
import type { ReactNode } from 'react'

interface Props {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  onFetch: () => void
  fetchLabel?: string
  fetching?: boolean
  error?: string
  duplicateUniqueId?: string | null
  preview?: ReactNode
}

// 外部数据源 (VNDB / Bangumi / Steam / DLsite) 的统一输入单元:
// 输入框与获取按钮并排对齐, 输入内容时不会引起纵向布局跳动
export const ExternalSourceField = ({
  label,
  placeholder,
  value,
  onChange,
  onFetch,
  fetchLabel = '获取',
  fetching = false,
  error,
  duplicateUniqueId,
  preview
}: Props) => {
  const hasValue = value.trim().length > 0

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-default-200/80 bg-default-50/40 p-3.5 dark:bg-default-100/20">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {duplicateUniqueId && (
          <KunLinkButton
            color="warning"
            target="_blank"
            href={`/${duplicateUniqueId}`}
            variant="flat"
            size="sm"
            endContent={<ExternalLink className="size-3.5" />}
          >
            查看重复条目
          </KunLinkButton>
        )}
      </div>

      <div className="flex items-start gap-2">
        <Input
          aria-label={label}
          size="sm"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          isInvalid={!!error}
          errorMessage={error}
          className="flex-1"
        />
        <KunButton
          color="primary"
          variant={hasValue ? 'solid' : 'flat'}
          size="sm"
          className="shrink-0"
          isDisabled={!hasValue}
          isPending={fetching}
          startContent={!fetching ? <Download className="size-3.5" /> : null}
          onPress={onFetch}
        >
          {fetchLabel}
        </KunButton>
      </div>

      {preview}
    </div>
  )
}
