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
      <h2 className="text-xl">游戏别名 (可选)</h2>
      <KunListInput
        aria-label="游戏别名"
        placeholder="输入后点击加号添加, 建议填写游戏的日语原名以便搜索"
        values={aliasList}
        onChange={onChange}
        duplicateMessage="请不要使用重复的别名"
        errorMessage={errors}
        display="sortable"
      >
        <p className="text-sm text-default-500">
          建议填写游戏的日语原名以便搜索, 我们强烈建议您将 Galgame 的日文原名,
          写为 <b>第一个</b> 别名。
        </p>
        <p className="text-sm text-default-500">
          如果您觉得这太麻烦, 只留下游戏的日文原名也完全可以
        </p>
        <p className="text-sm text-default-500">支持鼠标和触摸拖拽调整顺序</p>
      </KunListInput>
    </div>
  )
}
