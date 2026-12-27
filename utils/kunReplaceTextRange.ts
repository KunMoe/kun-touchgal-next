// 替换 textarea 里 [start, end) 这一段, 并把它记进浏览器的撤销历史。
//
// 拼出整段新文本再经受控的 value 写回, 浏览器当成脚本改值, 连同之前打的字一起不能撤销。
// execCommand('insertText') 等同用户自己输入: 自成一步撤销, 并触发 input 事件, 新文本照常从输入框的
// onChange 出来。它标着废弃, 但保留撤销历史没有替代的 API; 它不可用 (返回 false、抛错、没有改动)
// 时由 onFallback 拿整段新文本写回, 只是不能撤销。
//
// 焦点会落进输入框, 光标在插入的文本之后。退回时光标由调用方在渲染之后再定
export const kunReplaceTextRange = (
  textarea: HTMLTextAreaElement,
  start: number,
  end: number,
  text: string,
  onFallback: (value: string) => void
) => {
  const { value } = textarea
  const next = value.slice(0, start) + text + value.slice(end)

  textarea.focus()
  textarea.setSelectionRange(start, end)
  try {
    document.execCommand('insertText', false, text)
  } catch {
    // 由下面的比对接住
  }

  if (textarea.value !== next) {
    onFallback(next)
  }
}
