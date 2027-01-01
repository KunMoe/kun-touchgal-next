import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const {
  verifyHeaderCookieMock,
  gameFirstMock,
  encodeGameScreenshotMock,
  addGameScreenshotMock,
  removeGameScreenshotMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  gameFirstMock: vi.fn(),
  encodeGameScreenshotMock: vi.fn(),
  addGameScreenshotMock: vi.fn(),
  removeGameScreenshotMock: vi.fn()
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: { first: gameFirstMock }
  })
)

// 编码 (sharp) 与对象写入、建行、删行各有自己的测试 (pipeline.test.ts、gameScreenshot.test.ts),
// 路由测试只覆盖闸门与编排
vi.mock('~/app/api/game/screenshot/_upload', () => ({
  encodeGameScreenshot: encodeGameScreenshotMock
}))

vi.mock('~/server/storage/gameScreenshot', () => ({
  addGameScreenshot: addGameScreenshotMock,
  removeGameScreenshot: removeGameScreenshotMock
}))

import { DELETE, POST } from '~/app/api/game/screenshot/route'

const GAME_ID = 42
const SCREENSHOTS = [
  {
    id: 3,
    url: 'https://img.example.com/patch/42/screenshot/a/screenshot.avif'
  }
]
const ENCODED = {
  screenshot: Buffer.from('avif'),
  miniScreenshot: Buffer.from('avif mini')
}
const IMAGE_BYTES = [1, 2, 3]

const imageFile = (bytes: number[]) =>
  new File([new Uint8Array(bytes)], 'screenshot.webp')

const buildFormData = (fields: Record<string, string | File>) => {
  const formData = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    formData.append(key, value)
  }
  return formData
}

const validFields = (): Record<string, string | File> => ({
  gameId: String(GAME_ID),
  image: imageFile(IMAGE_BYTES)
})

const postRequest = (formData: FormData) =>
  new NextRequest('http://localhost/api/game/screenshot', {
    method: 'POST',
    body: formData
  })

const deleteRequest = (query: string) =>
  new NextRequest(`http://localhost/api/game/screenshot?${query}`, {
    method: 'DELETE'
  })

const asPayload = (role: number) => ({ uid: 7, name: 'kun', role })

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue(asPayload(3))
  gameFirstMock.mockResolvedValue({ id: GAME_ID })
  encodeGameScreenshotMock.mockResolvedValue(ENCODED)
  addGameScreenshotMock.mockResolvedValue({ screenshots: SCREENSHOTS })
  removeGameScreenshotMock.mockResolvedValue({ screenshots: [] })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /api/game/screenshot 解析与鉴权', () => {
  it('缺少图片时返回校验消息, 且解析先于鉴权不读会话', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await POST(
      postRequest(buildFormData({ gameId: String(GAME_ID) }))
    )

    expect(await res.json()).toBe('请上传文件')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(encodeGameScreenshotMock).not.toHaveBeenCalled()
  })

  it('未登录返回 用户未登录, 不查 Galgame', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await POST(postRequest(buildFormData(validFields())))

    expect(await res.json()).toBe('用户未登录')
    expect(gameFirstMock).not.toHaveBeenCalled()
    expect(addGameScreenshotMock).not.toHaveBeenCalled()
  })

  // 与重写同一个能力 (galgame.rewrite)
  it.each([1, 2])(
    'role %i 返回 本页面仅管理员可访问, 不编码不写入',
    async (role) => {
      verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
      const res = await POST(postRequest(buildFormData(validFields())))

      expect(await res.json()).toBe('本页面仅管理员可访问')
      expect(encodeGameScreenshotMock).not.toHaveBeenCalled()
      expect(addGameScreenshotMock).not.toHaveBeenCalled()
    }
  )

  it.each([3, 4])('role %i 通过闸门并完成上传', async (role) => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
    const res = await POST(postRequest(buildFormData(validFields())))

    expect(await res.json()).toEqual({ screenshots: SCREENSHOTS })
  })
})

describe('POST /api/game/screenshot 通过闸门后的编排', () => {
  it('Galgame 不存在时不编码不写入', async () => {
    gameFirstMock.mockResolvedValue(null)
    const res = await POST(postRequest(buildFormData(validFields())))

    expect(await res.json()).toBe('这个 Galgame 不存在')
    expect(encodeGameScreenshotMock).not.toHaveBeenCalled()
    expect(addGameScreenshotMock).not.toHaveBeenCalled()
  })

  it('编码返回错误串时原样返回, 不写入', async () => {
    encodeGameScreenshotMock.mockResolvedValue('图片尺寸过大')
    const res = await POST(postRequest(buildFormData(validFields())))

    expect(await res.json()).toBe('图片尺寸过大')
    expect(addGameScreenshotMock).not.toHaveBeenCalled()
  })

  it('图片字节交给编码, 编码结果与 gameId 交给 addGameScreenshot, 回出全部截图', async () => {
    const res = await POST(postRequest(buildFormData(validFields())))

    expect(await res.json()).toEqual({ screenshots: SCREENSHOTS })
    const [bytes] = encodeGameScreenshotMock.mock.calls[0] as [ArrayBuffer]
    expect([...new Uint8Array(bytes)]).toEqual(IMAGE_BYTES)
    expect(addGameScreenshotMock).toHaveBeenCalledWith(GAME_ID, ENCODED)
  })

  it('写入返回的业务错误原样回出', async () => {
    addGameScreenshotMock.mockResolvedValue('一个游戏最多 20 张截图')
    const res = await POST(postRequest(buildFormData(validFields())))

    expect(await res.json()).toBe('一个游戏最多 20 张截图')
  })
})

describe('DELETE /api/game/screenshot', () => {
  it('缺少截图 ID 时返回校验消息', async () => {
    const res = await DELETE(deleteRequest(`gameId=${GAME_ID}`))

    expect(typeof (await res.json())).toBe('string')
    expect(removeGameScreenshotMock).not.toHaveBeenCalled()
  })

  it.each([1, 2])('role %i 返回 本页面仅管理员可访问', async (role) => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
    const res = await DELETE(deleteRequest(`gameId=${GAME_ID}&screenshotId=3`))

    expect(await res.json()).toBe('本页面仅管理员可访问')
    expect(removeGameScreenshotMock).not.toHaveBeenCalled()
  })

  it('两个 id 交给 removeGameScreenshot, 回出剩下的截图', async () => {
    const res = await DELETE(deleteRequest(`gameId=${GAME_ID}&screenshotId=3`))

    expect(await res.json()).toEqual({ screenshots: [] })
    expect(removeGameScreenshotMock).toHaveBeenCalledWith(GAME_ID, 3)
  })
})
