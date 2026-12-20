import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

// 没写默认标签的 Tabs 在服务端不渲染面板 (水合之后才选中第一个), 换成直接渲染子项
vi.mock('~/components/ui/Tabs', () => ({
  Tabs: ({ children }: { children: ReactNode }) => children,
  Tab: ({ children }: { children: ReactNode }) => children
}))

import { EmailPreview } from '~/components/admin/email/EmailPreview'

// 预览的正文是超级管理员粘贴进来的 HTML: srcdoc 文档没有 sandbox, 里面的脚本就以本站的源执行
describe('EmailPreview 的 iframe', () => {
  it.each([
    ['页面底部的实时预览', false],
    ['发送前的确认弹窗', true]
  ])('%s: 带 sandbox, 只放开弹出新页面', (_, previewOnly) => {
    const html = renderToStaticMarkup(
      createElement(EmailPreview, { content: '<p>正文</p>', previewOnly })
    )

    // 按整份名单比: 不该放开的不止 allow-scripts 与 allow-same-origin
    const sandboxes = [...html.matchAll(/<iframe[^>]*>/g)].map(
      ([frame]) => /\ssandbox="([^"]*)"/.exec(frame)?.[1]
    )
    expect(sandboxes).toEqual(['allow-popups allow-popups-to-escape-sandbox'])
  })
})
