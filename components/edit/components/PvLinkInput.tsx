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
      <h2 className="text-xl">PV鉴赏 (可选)</h2>
      <Input
        variant="underlined"
        placeholder="PV 视频文件的链接, 例如 https://example.com/pv.mp4"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        isInvalid={!!errors}
        errorMessage={errors}
        description="填视频文件本身的地址 (mp4 / webm), 游戏页面的「PV鉴赏」会直接播放它; 不必再写进游戏介绍"
      />
    </div>
  )
}
