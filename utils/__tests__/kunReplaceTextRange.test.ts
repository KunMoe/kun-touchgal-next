import { afterEach, describe, expect, it, vi } from 'vitest'
import { kunReplaceTextRange } from '../kunReplaceTextRange'

// 撤销历史本身要在浏览器里验 (没有 DOM 测试层), 这里只钉住两条路径: 浏览器替我们改了就不再写回,
// 没改成就交回整段新文本
const createTextarea = (value: string) => {
  const textarea = {
    value,
    selectionStart: value.length,
    selectionEnd: value.length,
    focus: vi.fn(),
    setSelectionRange: (start: number, end: number) => {
      textarea.selectionStart = start
      textarea.selectionEnd = end
    }
  }
  return textarea
}

const run = (
  textarea: ReturnType<typeof createTextarea>,
  execCommand: (command: string, showUi: boolean, text: string) => boolean
) => {
  const onFallback = vi.fn()
  vi.stubGlobal('document', { execCommand })
  kunReplaceTextRange(
    textarea as unknown as HTMLTextAreaElement,
    6,
    11,
    '**world**',
    onFallback
  )
  return onFallback
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('kunReplaceTextRange', () => {
  it('浏览器插入成功: 只替换选区那一段, 不再写回整段', () => {
    const textarea = createTextarea('hello world!')
    const commands: string[] = []
    const onFallback = run(textarea, (command, _showUi, text) => {
      commands.push(command)
      const { value, selectionStart, selectionEnd } = textarea
      textarea.value =
        value.slice(0, selectionStart) + text + value.slice(selectionEnd)
      return true
    })

    expect(commands).toEqual(['insertText'])
    expect(textarea.focus).toHaveBeenCalledOnce()
    expect(textarea.value).toBe('hello **world**!')
    expect(onFallback).not.toHaveBeenCalled()
  })

  it.each([
    ['返回 false', () => false],
    ['返回 true 却没有改动', () => true],
    [
      '抛错',
      () => {
        throw new Error('execCommand is not supported')
      }
    ]
  ])('execCommand %s: 交回整段新文本', (_name, execCommand) => {
    const onFallback = run(createTextarea('hello world!'), execCommand)

    expect(onFallback).toHaveBeenCalledExactlyOnceWith('hello **world**!')
  })
})
