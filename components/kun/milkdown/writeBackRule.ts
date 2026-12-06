// 可视化编辑器把内容写回表单的规则。
//
// 表单里的介绍原文归作者所有。代码编辑逐字节写回; 可视化编辑器是客人: 它只会把整篇
// 文档重新序列化, 写回去的是它自己的写法 (`- ` 变 `* `、引用式链接变行内……)。所以它
// 只在用户确实改了内容时才写:
// - 序列化结果等于基线 (零输入时它对这份原文的输出), 就是没改, 表单里应当是原文;
// - 偏离了基线才算真实编辑, 写回序列化结果。
// 判据只看序列化结果, 不看事务是谁发的: 今天自发改文档的是「补尾段落」与「同步标题
// id」两个插件, 明天可能是别的; 用户点一下编辑区 (只动选区) 同样会触发前者

export interface KunWriteBackState {
  // 会话开始时表单里的原文
  readonly source: string
  // 零输入时编辑器对这份原文的序列化结果
  readonly baseline: string
  // 上一次交给表单的值; 会话开始时就是原文
  lastWritten: string
}

// 返回这一次该写进表单的值并记下它, 不该写时返回 null。同一份文档重复调用只写一次;
// 用户把内容撤销回原状时, 表单拿回的是原文字节
export const decideKunWriteBack = (
  state: KunWriteBackState,
  current: string,
  canWrite: boolean
): string | null => {
  const next = current === state.baseline ? state.source : current
  if (!canWrite || next === state.lastWritten) {
    return null
  }
  state.lastWritten = next
  return next
}
