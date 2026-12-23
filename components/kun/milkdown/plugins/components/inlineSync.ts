import { inlineSyncConfig } from '@milkdown/plugin-automd'
import type { Ctx } from '@milkdown/ctx'
import type { ShouldSyncNode } from '@milkdown/plugin-automd'

// 逐字打 `**重点**`, 打到 `**重点*` 时 automd 按 markdown 重读, 得到「字面 * + 斜体」; 再打一个 *,
// 光标前面就成了 `*重点*`, 斜体的输入规则抢先命中, 加粗变成斜体。`__重点__` 也一样。
// 判据是重读之后的文字: 正好少了开头那一对里的一个、和刚打的这一个。不能只看光标前面像不像
// 打了一半: `*2**3*`、`**a*b**` 的末尾也像, 重读出来却是对的
const splitsHalfTypedStrong: ShouldSyncNode = ({ nextNode, tr }) => {
  const { parent, parentOffset } = tr.selection.$from
  const before = parent.textBetween(0, parentOffset)
  const marker = before.at(-1)
  if (marker !== '*' && marker !== '_') {
    return false
  }
  const opening = before.lastIndexOf(marker + marker)
  const after = parent.textBetween(parentOffset, parent.content.size)
  return (
    opening >= 0 &&
    nextNode.textContent ===
      before.slice(0, opening) + before.slice(opening + 1, -1) + after
  )
}

// 加粗打了一半时跳过这一次重读, 打下一个字时照常。编辑器与测试 (typedStrong.test.ts) 用的是
// 同一个函数
export const configureKunInlineSync = (ctx: Ctx) => {
  ctx.update(inlineSyncConfig.key, (config) => ({
    ...config,
    shouldSyncNode: (context) =>
      config.shouldSyncNode(context) && !splitsHalfTypedStrong(context)
  }))
}
