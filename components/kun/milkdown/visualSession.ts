import { classifyKunRoundTrip } from '~/utils/markdown/roundTrip'
import { decideKunWriteBack } from './writeBackRule'
import type { KunRoundTripVerdict } from '~/utils/markdown/roundTrip'
import type { KunWriteBackState } from './writeBackRule'

// 一个可视化编辑器实例从挂载到销毁是一次会话。会话在视图建好、用户还碰不到它的那一刻
// 建立: 记下原文与基线, 判一次往返; 此后编辑器交来的每一份序列化结果都从 write 过。
//
// 不依赖编辑器本身 (只要「读出当前文档」与「设置能否编辑」两个口子), 所以这里的规矩
// 有单测; 把它接到 milkdown 上的那几行在 EditorProvider.tsx, 靠浏览器冒烟

export interface KunVisualSession {
  // 这份原文经编辑器往返之后发布结果变不变
  readonly verdict: KunRoundTripVerdict
  // 编辑器交来一份序列化结果: 按写回规则 (writeBackRule.ts) 决定要不要交给表单
  write: (markdown: string) => void
  // 把编辑器里当前的文档立刻过一遍写回规则, 不等防抖
  flush: () => void
  // 用户接受改写: 放开编辑与写回
  accept: () => void
}

interface KunVisualSessionHost {
  // 会话开始时表单里的原文
  source: string
  // 编辑器里当前文档的序列化结果
  read: () => string
  setEditable: (editable: boolean) => void
  onChange: (markdown: string) => void
}

export const createKunVisualSession = ({
  source,
  read,
  setEditable,
  onChange
}: KunVisualSessionHost): KunVisualSession => {
  // 基线取编辑器里此刻的文档, 不拿原文充数: 它已经是编辑器的写法了
  const state: KunWriteBackState = {
    source,
    baseline: read(),
    lastWritten: source
  }
  const verdict = classifyKunRoundTrip(source, state.baseline)

  // 写回会改变发布结果的介绍先只读, 用户接受之后才放开
  let canWrite = verdict.kind !== 'lossy'
  if (!canWrite) {
    setEditable(false)
  }

  const write = (markdown: string) => {
    const next = decideKunWriteBack(state, markdown, canWrite)
    if (next !== null) {
      onChange(next)
    }
  }

  return {
    verdict,
    write,
    flush: () => write(read()),
    accept: () => {
      canWrite = true
      setEditable(true)
    }
  }
}
