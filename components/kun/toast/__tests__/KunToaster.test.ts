import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import toast from 'react-hot-toast'
import { KunToaster } from '../KunToaster'
import { kunToastCustom } from '../announcement'

// 服务端渲染读的是 react-hot-toast 模块级 store 的当前内容, 先发 toast 再渲染就能看到它们的标记
const render = () => renderToStaticMarkup(createElement(KunToaster))

afterEach(() => {
  toast.remove()
})

describe('KunToaster', () => {
  it('包在 react-aria 的 top-layer 标记里, 且这层不参与布局', () => {
    expect(render()).toMatch(
      /^<div data-react-aria-top-layer="true" class="contents"><div data-rht-toaster=""/
    )
  })

  it('视觉层静音: 每条 toast 的消息节点 aria-live=off, 没有会自己播报的节点', () => {
    toast.error('评论内容不可为空')
    toast.success('评论发布成功')
    toast.loading('上传中')
    const html = render()

    expect(html).toContain('评论内容不可为空')
    expect(html.match(/aria-live="[a-z]+"/g)).toEqual([
      'aria-live="off"',
      'aria-live="off"',
      'aria-live="off"'
    ])
    expect(html).not.toContain('role="alert"')
  })

  it('custom toast 原样渲染, 不额外套 live 属性', () => {
    kunToastCustom(() => createElement('p', null, '签到成功'), {
      announce: '签到成功'
    })
    const html = render()

    expect(html).toContain('<p>签到成功</p>')
    expect(html).not.toMatch(/aria-live/)
  })
})
