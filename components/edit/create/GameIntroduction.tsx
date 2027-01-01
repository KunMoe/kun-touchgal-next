'use client'

import { Chip } from '~/components/ui/Chip'
import { KunDualEditorProvider } from '~/components/kun/milkdown/DualEditorProvider'
import { useCreateGameStore } from '~/store/editStore'
import { markdownToText } from '~/utils/markdownToText'

interface Props {
  errors: string | undefined
}

// 模块级函数, 引用稳定: 编辑器把它当作初始化 effect 的依赖
const setIntroduction = (introduction: string) =>
  useCreateGameStore.getState().update({ introduction })

export const GameIntroduction = ({ errors }: Props) => {
  const introduction = useCreateGameStore((state) => state.data.introduction)
  const wordCount = markdownToText(introduction).length

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-foreground">游戏介绍</h2>
          <Chip size="sm" variant="flat" color="danger">
            必填
          </Chip>
        </div>
        <span className="text-xs text-default-500">字数: {wordCount}</span>
      </div>
      {errors && <p className="text-xs text-danger-500">{errors}</p>}

      <KunDualEditorProvider value={introduction} onChange={setIntroduction} />
    </div>
  )
}
