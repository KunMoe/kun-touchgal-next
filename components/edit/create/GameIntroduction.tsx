'use client'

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

  return (
    <div className="space-y-2">
      <h2 className="text-xl">游戏介绍 (必须)</h2>
      <p className="text-sm text-default-500">
        游戏介绍涉及页面的 SEO, 建议填写 100 字以上。这里只写介绍正文,
        不必再写「游戏介绍」「游戏截图」「PV鉴赏」这几个标题: 截图与 PV
        在下面单独填写
      </p>
      {errors && <p className="text-xs text-danger-500">{errors}</p>}

      <KunDualEditorProvider value={introduction} onChange={setIntroduction} />

      <p className="text-sm text-default-500">
        字数: {markdownToText(introduction).length}
      </p>
    </div>
  )
}
