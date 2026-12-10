'use client'

import { Alert } from '~/components/ui/Alert'
import { KunButton } from '~/components/ui/Button'

interface Props {
  // 原文里经可视化编辑器保存后会变样的片段, 定位不到时是空的
  excerpts: string[]
  onLeave: () => void
  onAccept: () => void
}

// 可视化编辑器写回去会改变发布结果的介绍: 先只读, 由用户决定去代码编辑改, 还是
// 接受改写。判定见 utils/markdown/roundTrip.ts
export const KunLossyNotice = ({ excerpts, onLeave, onAccept }: Props) => {
  return (
    <Alert
      color="warning"
      variant="faded"
      title="可视化编辑器保存后, 这篇介绍发布出来会和现在不一样"
      description={
        excerpts.length > 0
          ? '下面这些内容它无法原样保留。现在是只读预览, 尚未改动任何内容'
          : '有内容它无法原样保留。现在是只读预览, 尚未改动任何内容'
      }
    >
      {excerpts.length > 0 && (
        <ul className="mt-2 w-full space-y-1">
          {excerpts.map((excerpt, index) => (
            <li key={index}>
              <code className="block rounded-lg bg-default-100 px-2 py-1 text-xs whitespace-pre-wrap break-all">
                {excerpt}
              </code>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <KunButton size="sm" color="primary" variant="flat" onPress={onLeave}>
          去代码编辑修改
        </KunButton>
        <KunButton size="sm" color="warning" variant="flat" onPress={onAccept}>
          接受改写并编辑
        </KunButton>
      </div>
    </Alert>
  )
}
