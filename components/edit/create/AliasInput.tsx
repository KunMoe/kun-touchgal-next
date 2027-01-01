'use client'

import { useShallow } from 'zustand/react/shallow'
import { useCreateGameStore } from '~/store/editStore'
import { KunListInput } from '~/components/kun/form/KunListInput'

interface Props {
  errors: string | undefined
}

export const AliasInput = ({ errors }: Props) => {
  const { data, update } = useCreateGameStore(
    useShallow((state) => ({ data: state.data, update: state.update }))
  )

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-medium text-foreground">游戏别名</h2>
        <span className="text-xs text-default-500">可选</span>
      </div>
      <KunListInput
        aria-label="游戏别名"
        placeholder="输入别名后按回车或点击加号添加"
        values={data.alias}
        onChange={(alias) => update({ alias })}
        duplicateMessage="请不要使用重复的别名"
        errorMessage={errors}
        display="sortable"
      />
    </div>
  )
}
