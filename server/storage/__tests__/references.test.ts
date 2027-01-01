import { describe, expect, it, vi } from 'vitest'
import { prismaModule } from '~/prisma/__tests__/support/prismaDouble'
import {
  isS3ObjectReferenced,
  keyFromContent
} from '~/server/storage/references'

// 出箱删对象之前的判定: 截图对象的持有者是 game_screenshot.url。封面与资源两支的语义在
// s3Outbox.db.test.ts 的真库上测
describe('isS3ObjectReferenced: 游戏截图', () => {
  const DIR = 'patch/42/screenshot/0f8c8a8e-3a3b-4c5d-9e6f-1a2b3c4d5e6f'
  const FULL = `${DIR}/screenshot.avif`
  const MINI = `${DIR}/screenshot-mini.avif`
  // 只存一个对象的时期留下的 key
  const SINGLE = `${DIR}.avif`
  const OTHER =
    'https://img.example.test/patch/42/screenshot/1a2b3c4d-5e6f-4a8b-9c0d-0f8c8a8e3a3b/screenshot.avif'
  const screenshotAll = vi.fn()
  const linkFirst = vi.fn()
  const { prisma } = prismaModule({
    game_screenshot: { all: screenshotAll },
    game_resource_link: { first: linkFirst }
  })

  // 行的 url 指大图: 小图没有自己的行, 跟着大图算
  it.each([
    ['大图', FULL, FULL],
    ['小图', MINI, FULL],
    ['只存一个对象的存量', SINGLE, SINGLE]
  ])(
    '%s: 这个游戏有一行指向这张截图就算在用, 换过域名的地址也算',
    async (_, key, pointer) => {
      screenshotAll.mockResolvedValue([
        { url: 'https://img.example.test/uploads/legacy.avif' },
        { url: `https://old-domain.example.test/${pointer}` }
      ])

      expect(await isS3ObjectReferenced(prisma, key)).toBe(true)
      // 只查这个游戏的截图行
      expect(screenshotAll).toHaveBeenCalledWith({
        where: { game_id: 42 },
        select: { url: true }
      })
      // 不落到资源链接那一支
      expect(linkFirst).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['大图', FULL],
    ['小图', MINI],
    ['只存一个对象的存量', SINGLE]
  ])('%s: 行已经删掉 (或指向别的截图) 就是无引用', async (_, key) => {
    screenshotAll.mockResolvedValue([{ url: OTHER }])
    expect(await isS3ObjectReferenced(prisma, key)).toBe(false)

    screenshotAll.mockResolvedValue([])
    expect(await isS3ObjectReferenced(prisma, key)).toBe(false)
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
