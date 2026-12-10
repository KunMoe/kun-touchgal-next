import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Textarea } from '../Textarea'
import { kunTextareaHeight, kunTextareaLimitReached } from '../textareaAutosize'
import { v2Slots } from '../v2/engine'
import { v2Input } from '../v2/input.gen'
import { cn } from '~/utils/cn'
import type { UseFormRegisterReturn } from 'react-hook-form'
import type { TextareaProps } from '../Textarea'

const render = (props: TextareaProps) =>
  renderToStaticMarkup(createElement(Textarea, props))

const openTag = (html: string, slot: string) =>
  new RegExp(`<[a-z]+ [^>]*data-slot="${slot}"[^>]*>`).exec(html)?.[0] ?? ''

const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]

// 与 textField.tsx 传给表的取值相同 (没写的外观属性取表的缺省)
const slotsAt = (
  labelPlacement: 'outside' | 'outside-top',
  isMultiline: boolean,
  isInvalid = false
) =>
  v2Slots(v2Input, {
    variant: undefined,
    size: undefined,
    fullWidth: undefined,
    isDisabled: false,
    isRequired: undefined,
    isInvalid,
    isClearable: false,
    isMultiline,
    labelPlacement,
    disableAnimation: false
  })

describe('随内容增高的高度 (react-textarea-autosize 8.5.9 的夹取)', () => {
  // 行高 20px、无内边距与边框 (表里 textarea 的样子)
  const row = { rowHeight: 20, chrome: 0 }

  it('1 行起步: 一行字就是一行高', () => {
    expect(
      kunTextareaHeight({ ...row, contentHeight: 20, minRows: 1, maxRows: 5 })
    ).toBe(20)
  })

  it('内容不足 minRows 时按 minRows (缺省 3 行)', () => {
    expect(
      kunTextareaHeight({ ...row, contentHeight: 20, minRows: 3, maxRows: 8 })
    ).toBe(60)
  })

  it('内容在上下限之间时随内容', () => {
    expect(
      kunTextareaHeight({ ...row, contentHeight: 100, minRows: 3, maxRows: 8 })
    ).toBe(100)
  })

  it('超过 maxRows 封顶', () => {
    expect(
      kunTextareaHeight({ ...row, contentHeight: 400, minRows: 1, maxRows: 5 })
    ).toBe(100)
  })

  it('border-box 下上下限都加上内边距与边框', () => {
    const boxed = { rowHeight: 20, chrome: 16 }
    expect(
      kunTextareaHeight({ ...boxed, contentHeight: 36, minRows: 3, maxRows: 5 })
    ).toBe(76)
    expect(
      kunTextareaHeight({
        ...boxed,
        contentHeight: 400,
        minRows: 3,
        maxRows: 5
      })
    ).toBe(116)
  })

  it('到顶判定照 v2: 只在 maxRows > minRows 时更新, 否则沿用上一次', () => {
    expect(kunTextareaLimitReached(100, 20, 1, 5, false)).toBe(true)
    expect(kunTextareaLimitReached(80, 20, 1, 5, true)).toBe(false)
    expect(kunTextareaLimitReached(100, 20, 3, 3, false)).toBe(false)
    expect(kunTextareaLimitReached(100, 20, 3, 3, true)).toBe(true)
  })

  // 根字号 17px 时 text-sm 的行高 21.25px: field-sizing 的 5 行框 106.25px, offsetHeight 读出 106
  it('到顶判定容得下整数高度与小数行高之间的取整', () => {
    expect(kunTextareaLimitReached(106, 21.25, 1, 5, false)).toBe(true)
    expect(kunTextareaLimitReached(85, 21.25, 1, 5, true)).toBe(false)
  })

  it('行高带一位小数 (21.6px) 时, 5 行的框 108px 算到顶', () => {
    expect(kunTextareaLimitReached(108, 21.6, 1, 5, false)).toBe(true)
  })

  it('maxRows === minRows 时不论高度都沿用上一次', () => {
    expect(kunTextareaLimitReached(106, 21.25, 5, 5, false)).toBe(false)
    expect(kunTextareaLimitReached(0, 21.25, 5, 5, true)).toBe(true)
  })
})

describe('Textarea 的 DOM', () => {
  it('行数上下限写成内联的 lh 上下限 (脚本运行前就是夹好的高度), 缺省 3 / 8 行', () => {
    const style = attr(openTag(render({ value: '' }), 'input'), 'style')
    expect(style).toContain('field-sizing:content')
    expect(style).toContain('min-height:3lh')
    expect(style).toContain('max-height:8lh')

    const chat = attr(
      openTag(render({ value: '', minRows: 1, maxRows: 5 }), 'input'),
      'style'
    )
    expect(chat).toContain('min-height:1lh')
    expect(chat).toContain('max-height:5lh')
  })

  it('没到顶时藏起滚动条 (v2 的 data-hide-scroll)', () => {
    expect(
      attr(openTag(render({ value: '' }), 'input'), 'data-hide-scroll')
    ).toBe('true')
  })

  it('有 label: 标签取 outside-top 的类 (与有 label 的 Input 相同), 输入框外层是 outside-top 加 py-2', () => {
    const html = render({
      label: '简介',
      value: '',
      isInvalid: true,
      errorMessage: '太长了'
    })
    const top = slotsAt('outside-top', true, true)
    const wrapper = cn(top.inputWrapper, 'py-2')
    // 补的类确实改变了外层 (outside-top 的多行没有这条规则), 下面的相等才有意义
    expect(wrapper).not.toBe(top.inputWrapper)

    expect(html.indexOf('data-slot="label"')).toBeLessThan(
      html.indexOf('data-slot="input-wrapper"')
    )
    expect(html).not.toContain('data-slot="main-wrapper"')
    expect(attr(openTag(html, 'label'), 'class')).toBe(top.label)
    // 同一组类, 只是顺序不同 (单行与多行各由一条复合规则带进 relative)
    const tokens = (classes: string) => classes.split(' ').sort()
    expect(tokens(top.label)).toEqual(
      tokens(slotsAt('outside-top', false, true).label)
    )
    expect(attr(openTag(html, 'input-wrapper'), 'class')).toBe(wrapper)
    expect(html.indexOf('data-slot="error-message"')).toBeGreaterThan(
      html.indexOf('</textarea>')
    )
  })

  it('没有 label: 输入框外层照旧取 outside 的类, 不另加类', () => {
    const html = render({ placeholder: '输入消息', value: '' })

    expect(html).not.toContain('data-slot="label"')
    expect(attr(openTag(html, 'input-wrapper'), 'class')).toBe(
      slotsAt('outside', true).inputWrapper
    )
  })

  it('register() 展开不渲染初值, 受控时渲染 value', () => {
    const registered: UseFormRegisterReturn<'introduction'> = {
      name: 'introduction',
      onChange: () => Promise.resolve(),
      onBlur: () => Promise.resolve(),
      ref: () => {}
    }
    expect(render({ label: 'L', ...registered })).toMatch(/><\/textarea>/)
    expect(render({ value: '第一行' })).toContain('>第一行</textarea>')
  })

  it('classNames.inputWrapper 并进输入框外层的类', () => {
    const html = render({
      value: '',
      classNames: { inputWrapper: 'kun-probe-wrapper' }
    })
    expect(attr(openTag(html, 'input-wrapper'), 'class')).toContain(
      'kun-probe-wrapper'
    )
  })
})
