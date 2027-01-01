'use client'

import { Input } from '~/components/ui/Input'

interface Props {
  value: string
  onChange: (value: string) => void
  errors?: string
}

export const PvLinkInput = ({ value, onChange, errors }: Props) => {
  return (
    <div className="w-full space-y-2">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold text-foreground">游戏视频</h2>
        <span className="text-xs text-default-500">可选</span>
      </div>
      <Input
        aria-label="游戏视频链接"
        placeholder="例如 https://example.com/pv.mp4"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        isInvalid={!!errors}
        errorMessage={errors}
      />
    </div>
  )
}
