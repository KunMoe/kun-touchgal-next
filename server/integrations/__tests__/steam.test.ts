import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))
// 表现在是空的: 换一张非空表才看得出在线路径确实用了它
vi.mock('~/lib/steamDirtyTag', () => ({ lowQualitySteamTags: ['恋爱模拟'] }))

import { kunLog } from '~/lib/log.server'
import { getSteamSnapshot } from '~/server/integrations/steam'

const respond = (body: unknown, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status }))
  )

afterEach(() => {
  vi.unstubAllGlobals()
  vi.mocked(kunLog).mockClear()
})

describe('getSteamSnapshot', () => {
  it('剔除低质量标签; 开发商的链接作官网, 没有链接就不带', async () => {
    respond({
      success: true,
      warning: null,
      data: {
        name: 'N',
        aliases: { english: 'E', japanese: null },
        releaseDate: '2024-01-01',
        tags: ['视觉小说', '恋爱模拟'],
        developers: [
          { name: 'A', link: 'https://a.example' },
          { name: 'B', link: null }
        ]
      }
    })

    await expect(getSteamSnapshot(1)).resolves.toEqual({
      name: 'N',
      aliases: { english: 'E' },
      released: '2024-01-01',
      tags: ['视觉小说'],
      developers: [{ name: 'A', website: 'https://a.example' }, { name: 'B' }]
    })
  })

  it('代理答复 success: false 时当作没有这个条目, 上游给的原因记一行', async () => {
    respond({ success: false, warning: null, error: 'APP_NOT_AVAILABLE' })

    await expect(getSteamSnapshot(7)).resolves.toBeNull()
    expect(kunLog).toHaveBeenCalledExactlyOnceWith('external.not_found', {
      source: 'steam',
      id: '7',
      reason: 'APP_NOT_AVAILABLE'
    })
  })

  // 没见过代理用 404 表示「没有这个游戏」(不存在的 appid 回的是 504), 404 只能是地址不对
  it('404 不当「没有」, 按地址问题报', async () => {
    respond({ error: 'not found' }, 404)

    await expect(getSteamSnapshot(1)).rejects.toMatchObject({
      dependency: 'steam',
      scope: 'misconfigured',
      status: 404
    })
  })

  // 名称为空的那批应答 (返回键与 appid 不一致) 里标签与开发商仍有值, 会社抓取照用
  it('名称为 null 时快照照常给出, 名称留 null', async () => {
    respond({
      success: true,
      data: {
        name: null,
        aliases: null,
        releaseDate: null,
        tags: ['视觉小说'],
        developers: [{ name: 'A' }]
      }
    })

    await expect(getSteamSnapshot(1)).resolves.toEqual({
      name: null,
      aliases: {},
      released: '',
      tags: ['视觉小说'],
      developers: [{ name: 'A' }]
    })
  })
})
