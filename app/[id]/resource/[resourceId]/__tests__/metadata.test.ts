import { beforeAll, describe, expect, it, vi } from 'vitest'
import { renderKunMarkdown } from '~/server/render/renderKunMarkdown'
import { generateKunMetadataTemplate } from '../metadata'
import type { PatchResourceDetail } from '~/app/api/patch/resource/detail'

// 备注取真实渲染管线的产物; 关掉 Redis 配置让渲染不走缓存, 测试不触网
beforeAll(() => {
  vi.stubEnv('REDIS_HOST', '')
  vi.stubEnv('REDIS_PORT', '')
})

const metadataOf = async (markdown: string) => {
  const { html } = await renderKunMarkdown('note', markdown)
  return generateKunMetadataTemplate(
    {
      contentLimit: 'sfw',
      patchName: '某作品',
      resource: {
        id: 42,
        uniqueId: 'abcd1234',
        name: '某资源',
        section: 'galgame',
        noteHtml: html
      }
    } as PatchResourceDetail,
    false
  )
}

describe('资源页的描述', () => {
  it('取备注的显示文本: 标题不转大写, 链接与图片地址不进描述', async () => {
    const metadata = await metadataOf(
      '# Read Me First\n\n解压密码见 [说明](https://example.com/readme) ![图](https://cdn.example.com/a.webp)\n\n第二段'
    )

    expect(metadata.description).toBe('Read Me First 解压密码见 说明 第二段')
  })

  it('按码点截到 170', async () => {
    const metadata = await metadataOf(`${'字'.repeat(169)}😀尾`)

    expect(metadata.description).toBe(`${'字'.repeat(169)}😀`)
  })
})
