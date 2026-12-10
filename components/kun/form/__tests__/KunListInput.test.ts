import { createElement, isValidElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { Input } from '~/components/ui/Input'
import toast from 'react-hot-toast'
import { SortableAliasChips } from '~/components/edit/components/SortableAliasChips'
import { aliasKey } from '~/utils/term/normalize'
import { KunListInput } from '../KunListInput'
import type { ReactElement, ReactNode } from 'react'
import type { KunListInputProps } from '../KunListInput'

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }))

// 加一项的规则在 utils/__tests__/kunListInput.test.ts。这里看组件有没有接对: 在探针组件的
// 渲染里直接调 KunListInput, 从它返回的元素树里按组件类型找到输入框、加号与 chip, 手工喂事件
type AnyElement = ReactElement<Record<string, any>>

const collect = (node: ReactNode, type: unknown, found: AnyElement[] = []) => {
  if (Array.isArray(node)) {
    node.forEach((child) => collect(child as ReactNode, type, found))
  } else if (isValidElement(node)) {
    const element = node as AnyElement
    if (element.type === type) {
      found.push(element)
    }
    collect(element.props.children as ReactNode, type, found)
  }
  return found
}

const mount = (overrides: Partial<KunListInputProps> = {}) => {
  const onChange = vi.fn()
  const onDraftChange = vi.fn()
  const props = {
    label: '别名',
    values: ['one', 'two'],
    onChange,
    duplicateMessage: '已经有了',
    draft: ' Three ',
    onDraftChange,
    ...overrides
  } as KunListInputProps
  let tree: ReactNode
  const Probe = () => {
    tree = KunListInput(props)
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  const [input] = collect(tree, Input)
  const [plus] = collect(tree, KunButton)
  return {
    onChange,
    onDraftChange,
    input: input.props,
    plus: plus.props,
    chips: collect(tree, Chip),
    sortable: collect(tree, SortableAliasChips)
  }
}

const key = (name: string, keyCode = 13, isComposing = false) => ({
  key: name,
  keyCode,
  nativeEvent: { isComposing },
  preventDefault: vi.fn()
})

beforeEach(() => {
  vi.mocked(toast.error).mockReset()
})

describe('KunListInput', () => {
  it('回车: 先 preventDefault (不让外层表单提交), 加一项, 清空输入', () => {
    const view = mount()
    const event = key('Enter')

    view.input.onKeyDown(event)

    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(view.onChange).toHaveBeenCalledWith(['one', 'two', 'Three'])
    expect(view.onDraftChange).toHaveBeenCalledWith('')
  })

  it('输入法确认回车: 仍然 preventDefault, 但不加项也不清空', () => {
    for (const event of [key('Enter', 229), key('Enter', 13, true)]) {
      const view = mount()

      view.input.onKeyDown(event)

      expect(event.preventDefault).toHaveBeenCalledTimes(1)
      expect(view.onChange).not.toHaveBeenCalled()
      expect(view.onDraftChange).not.toHaveBeenCalled()
    }
  })

  it('别的键不管', () => {
    const view = mount()
    const event = key('a', 65)

    view.input.onKeyDown(event)

    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(view.onChange).not.toHaveBeenCalled()
  })

  it('重复: 弹提示, 不改列表, 输入保留', () => {
    const view = mount({ draft: ' two ' })

    view.input.onKeyDown(key('Enter'))

    expect(toast.error).toHaveBeenCalledWith('已经有了')
    expect(view.onChange).not.toHaveBeenCalled()
    expect(view.onDraftChange).not.toHaveBeenCalled()
  })

  it('空输入: 什么都不做, 也不提示', () => {
    const view = mount({ draft: '   ' })

    view.input.onKeyDown(key('Enter'))

    expect(toast.error).not.toHaveBeenCalled()
    expect(view.onChange).not.toHaveBeenCalled()
  })

  it('normalize 按字段传: 别名转小写后判重', () => {
    const view = mount({ normalize: aliasKey, draft: 'ONE' })

    view.input.onKeyDown(key('Enter'))

    expect(toast.error).toHaveBeenCalledWith('已经有了')
    expect(view.onChange).not.toHaveBeenCalled()
  })

  it('点加号与回车是同一条路', () => {
    const view = mount()

    view.plus.onPress()

    expect(view.onChange).toHaveBeenCalledWith(['one', 'two', 'Three'])
    expect(view.onDraftChange).toHaveBeenCalledWith('')
  })

  it('输入框显示调用方持有的 draft, 改动交回调用方', () => {
    const view = mount()

    expect(view.input.value).toBe(' Three ')
    view.input.onValueChange('x')
    expect(view.onDraftChange).toHaveBeenCalledWith('x')
  })

  it('chip 的关闭按下标删', () => {
    const view = mount()

    expect(view.chips.map((chip) => chip.props.children)).toEqual([
      'one',
      'two'
    ])
    view.chips[0].props.onClose()
    expect(view.onChange).toHaveBeenCalledWith(['two'])
  })

  it('可排序的列表: 排序与删除都从 onChange 出去', () => {
    const view = mount({ display: 'sortable' })
    const [sortable] = view.sortable

    expect(view.chips).toEqual([])
    sortable.props.onReorder(['two', 'one'])
    expect(view.onChange).toHaveBeenLastCalledWith(['two', 'one'])
    sortable.props.onRemove(1)
    expect(view.onChange).toHaveBeenLastCalledWith(['one'])
  })

  it('读屏名字: 有 label 用 label, 没有时用 aria-label; 加号的名字由它派生', () => {
    const labelled = mount()
    expect(labelled.input.label).toBe('别名')
    expect(labelled.plus['aria-label']).toBe('添加别名')

    const bare = mount({ label: undefined, 'aria-label': '游戏别名' })
    expect(bare.input.label).toBeUndefined()
    expect(bare.input['aria-label']).toBe('游戏别名')
    expect(bare.plus['aria-label']).toBe('添加游戏别名')
  })

  it('错误文案接到输入框上', () => {
    expect(mount().input.isInvalid).toBe(false)
    const view = mount({ errorMessage: '别名过长' })
    expect([view.input.isInvalid, view.input.errorMessage]).toEqual([
      true,
      '别名过长'
    ])
  })
})
