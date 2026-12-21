import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { toKunIsoDate } from '~/utils/isoDate'
import { UserResourceCard } from '../Card'

// 封面在图片到达之前就要占好 16:9 的位置, 否则一页 20 张卡片逐张撑高 (CLS)。高度只由宽度推出:
// 宽高都写满 (size-full / h-full) 时高度取自弹性行里被拉伸的容器, 宽高比不生效; 留着 KunImage 的外层
// 容器时它按 fit-content 收缩, 图片到达之前宽度取自替代文字
const html = renderToString(
  createElement(UserResourceCard, {
    resource: {
      id: 1,
      patchUniqueId: 'abcd1234',
      patchId: 1,
      patchName: 'kun-resource',
      patchBanner: 'https://example.com/patch/1/banner/banner.avif',
      type: [],
      language: [],
      platform: [],
      emulatorType: [],
      modelName: '',
      created: toKunIsoDate(new Date('2026-01-01T00:00:00.000Z'))
    }
  })
)

describe('UserResourceCard 的封面预留位置', () => {
  it('img 按宽度与 16:9 定高, 不写高度', () => {
    const img = html.match(/<img\b[^>]*>/)![0]
    const tokens = img.match(/class="([^"]*)"/)![1].split(/\s+/)

    expect(img).toContain('aspect-ratio:16/9')
    expect(tokens).toContain('w-full')
    expect(tokens).not.toContain('size-full')
    expect(tokens).not.toContain('h-full')
  })

  it('img 外面没有按 fit-content 收缩的容器', () => {
    expect(html).not.toContain('max-width:fit-content')
  })
})
