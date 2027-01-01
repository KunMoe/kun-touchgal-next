'use client'

import { Input } from '~/components/ui/Input'

interface Props {
  value: string
  onChange: (value: string) => void
  errors?: string
}

export const OfficialLinkInput = ({ value, onChange, errors }: Props) => {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-default-200/80 bg-default-50/40 p-3.5 dark:bg-default-100/20">
      <span className="text-sm font-medium text-foreground">官方购买链接</span>
      <Input
        aria-label="官方购买链接"
        size="sm"
        placeholder="例如 https://example.com/game"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        isInvalid={!!errors}
        errorMessage={errors}
      />
    </div>
  )
}
