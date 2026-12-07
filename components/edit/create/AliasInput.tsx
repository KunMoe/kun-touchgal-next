'use client'

import { useShallow } from 'zustand/react/shallow'
import { useCreatePatchStore } from '~/store/editStore'
import { KunListInput } from '~/components/kun/form/KunListInput'

interface Props {
  errors: string | undefined
}

export const AliasInput = ({ errors }: Props) => {
  const { data, update } = useCreatePatchStore(
    useShallow((state) => ({ data: state.data, update: state.update }))
  )

  return (
    <div className="space-y-2">
      <h2 className="text-xl">游戏别名 (可选)</h2>
      <KunListInput
        aria-label="游戏别名"
        placeholder="输入后点击加号添加"
        values={data.alias}
        onChange={(alias) => update({ alias })}
        duplicateMessage="请不要使用重复的别名"
        errorMessage={errors}
        display="sortable"
      >
        <p className="text-sm text-default-500">
          建议填写游戏的日语原名以便搜索, 我们强烈建议您将 Galgame 的日文原名,
          写为 <b>第一个</b> 别名。
        </p>
        <p className="text-sm text-default-500">
          游戏的第一个别名将会作为 SEO 信息加入 Galgame 详情页
        </p>
        <p className="text-sm text-default-500">支持鼠标和触摸拖拽调整顺序</p>
      </KunListInput>
    </div>
  )
}
