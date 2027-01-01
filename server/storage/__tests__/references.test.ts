import { describe, expect, it, vi } from 'vitest'
import { prismaModule } from '~/prisma/__tests__/support/prismaDouble'
import {
  isS3ObjectReferenced,
  keyFromContent
} from '~/server/storage/references'

// 出箱删对象之前的判定: 截图对象的持有者是 game_screenshot.url。封面与资源两支的语义在
// s3Outbox.db.test.ts 的真库上测
describe('isS3ObjectReferenced: 游戏截图', () => {
  const KEY = 'patch/42/screenshot/0f8c8a8e-3a3b-4c5d-9e6f-1a2b3c4d5e6f.avif'
  const screenshotAll = vi.fn()
  const linkFirst = vi.fn()
  const { prisma } = prismaModule({
    game_screenshot: { all: screenshotAll },
    game_resource_link: { first: linkFirst }
  })

  it('这个游戏有一行指向它就算在用, 换过域名的地址也算', async () => {
    screenshotAll.mockResolvedValue([
      { url: 'https://img.example.test/uploads/legacy.avif' },
      { url: `https://old-domain.example.test/${KEY}` }
    ])

    expect(await isS3ObjectReferenced(prisma, KEY)).toBe(true)
    // 只查这个游戏的截图行
    expect(screenshotAll).toHaveBeenCalledWith({
      where: { game_id: 42 },
      select: { url: true }
    })
    // 不落到资源链接那一支
    expect(linkFirst).not.toHaveBeenCalled()
  })

  it('行已经删掉 (或指向别的对象) 就是无引用', async () => {
    screenshotAll.mockResolvedValue([
      {
        url: 'https://img.example.test/patch/42/screenshot/1a2b3c4d-5e6f-4a8b-9c0d-0f8c8a8e3a3b.avif'
      }
    ])
    expect(await isS3ObjectReferenced(prisma, KEY)).toBe(false)

    screenshotAll.mockResolvedValue([])
    expect(await isS3ObjectReferenced(prisma, KEY)).toBe(false)
  })
})

describe('keyFromContent', () => {
  it('取存储地址之后的对象 key', () => {
    expect(
      keyFromContent('https://cloud.example.test/patch/12/resource/abc/f.zip')
    ).toBe('patch/12/resource/abc/f.zip')
  })

  it('换过域名、带子路径的存储地址照样取得出', () => {
    expect(
      keyFromContent('https://cdn.example.test/kun/patch/3/resource/h/a b.7z')
    ).toBe('patch/3/resource/h/a b.7z')
  })

  it('取第一个「/patch/<数字>/resource/」起的尾段', () => {
    expect(
      keyFromContent('https://x.test/patch/1/resource/h/patch/2/resource/f')
    ).toBe('patch/1/resource/h/patch/2/resource/f')
  })

  it('要求前面是路径分隔符, 段号必须是数字', () => {
    expect(keyFromContent('https://x.test/xpatch/1/resource/h/f')).toBeNull()
    expect(keyFromContent('https://x.test/patch/tmp/resource/h/f')).toBeNull()
    expect(keyFromContent('patch/1/resource/h/f')).toBeNull()
  })

  it('不是资源前缀的地址返回 null', () => {
    expect(keyFromContent('https://x.test/patch/1/banner/b.avif')).toBeNull()
    expect(keyFromContent('https://x.test/patch/1/resource/')).toBeNull()
    expect(keyFromContent('')).toBeNull()
  })
})
