'use client'

import { KunListInput } from '~/components/kun/form/KunListInput'

interface Props {
  aliasList: string[]
  onChange: (next: string[]) => void
  errors?: string
}

export const AliasManager = ({ aliasList, onChange, errors }: Props) => {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-medium text-foreground">游戏别名</h2>
        <span className="text-xs text-default-500">可选</span>
      </div>
      <KunListInput
        aria-label="游戏别名"
        placeholder="输入别名后按回车或点击加号添加"
        values={aliasList}
        onChange={onChange}
        duplicateMessage="请不要使用重复的别名"
        errorMessage={errors}
        display="sortable"
      />
    </div>
  )
}
