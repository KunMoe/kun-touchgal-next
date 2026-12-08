import { beforeAll, describe, expect, it, vi } from 'vitest'
import { renderKunMarkdown } from '~/server/render/renderKunMarkdown'
import { generateKunMetadataTemplate } from '../metadata'
import type { Patch, PatchIntroduction } from '~/types/api/patch'

// 简介取真实渲染管线的产物: 描述的来源是读者实际拿到的 HTML。
// 关掉 Redis 配置让渲染不走缓存, 测试不触网
beforeAll(() => {
  vi.stubEnv('REDIS_HOST', '')
  vi.stubEnv('REDIS_PORT', '')
})

const PATCH = {
  uniqueId: 'abcd1234',
  name: '某作品',
  alias: [] as string[],
  platform: ['windows'],
  contentLimit: 'sfw',
  banner: 'https://img.example/banner.avif',
  user: { id: 1, name: '某发布者', avatar: '' },
  created: '2026-01-01T00:00:00.000Z',
  updated: '2026-01-02T00:00:00.000Z'
} as Patch

const metadataOf = async (markdown: string) => {
  const { html } = await renderKunMarkdown('introduction', markdown)
  return generateKunMetadataTemplate(
    PATCH,
    { introduction: html } as PatchIntroduction,
    false
  )
}

describe('作品页的描述', () => {
  it('页面描述与 og / twitter 描述出自同一个投影', async () => {
    const metadata = await metadataOf(
      '## Summer Pockets REFLECTION BLUE\n\n夏日的鸟白岛, [官网](https://key.example/summer/) 现已开放。\n\n![封面](https://cdn.example.com/cover.webp)\n\n::kun-link{href="https://pan.example.com/s/abc" text="网盘下载"}\n\n正文第二段'
    )

    // 拉丁字母标题不转大写; 链接、图片地址与外链卡片不进描述
    const expected =
      'Summer Pockets REFLECTION BLUE 夏日的鸟白岛, 官网 现已开放。 正文第二段'
    expect(metadata.description).toBe(expected)
    expect(metadata.openGraph?.description).toBe(expected)
    expect(metadata.twitter?.description).toBe(expected)
  })

  it('按码点截到 170, 不劈开代理对', async () => {
    const metadata = await metadataOf(`${'字'.repeat(169)}😀${'尾'.repeat(10)}`)

    expect(metadata.description).toBe(`${'字'.repeat(169)}😀`)
    expect(metadata.openGraph?.description).toBe(`${'字'.repeat(169)}😀`)
  })

  it('没有简介时描述为空串, 不回落到站点描述', async () => {
    const metadata = await metadataOf('')

    expect(metadata.description).toBe('')
    expect(metadata.openGraph?.description).toBe('')
  })
})
