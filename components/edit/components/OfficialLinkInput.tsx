'use client'

import { Input } from '~/components/ui/Input'

interface Props {
  value: string
  onChange: (value: string) => void
  errors?: string
}

export const OfficialLinkInput = ({ value, onChange, errors }: Props) => {
  return (
    <div className="w-full space-y-2">
      <h2 className="text-xl">官方购买链接 (可选)</h2>
      <Input
        variant="underlined"
        placeholder="DLsite / Steam 之外的购买页或官网地址, 例如 https://example.com/game"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        isInvalid={!!errors}
        errorMessage={errors}
        description="DLsite 与 Steam 的购买链接由上方的 DLSite Code 与 Steam ID 得出, 不必填在这里"
      />
    </div>
  )
}
