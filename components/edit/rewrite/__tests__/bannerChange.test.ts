import { beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchFormData } = vi.hoisted(() => ({
  fetchFormData: vi.fn()
}))

vi.mock('~/utils/kunFetch', () => ({
  kunFetchFormData: fetchFormData
}))

import { applyRewriteBannerChange } from '../bannerChange'

const image = {
  cropped: new Blob(['cropped']),
  original: new Blob(['original'])
}

// FormData 取回来的是包了一层的 File, 按内容认
const textOf = (form: FormData, field: string) =>
  (form.get(field) as Blob).text()

beforeEach(() => {
  vi.resetAllMocks()
  fetchFormData.mockResolvedValue({ banner: 'https://example.com/new.avif' })
})

describe('重写页还没提交的新封面', () => {
  it('没有新封面时不发请求', async () => {
    expect(await applyRewriteBannerChange(7, null)).toEqual([])
    expect(fetchFormData).not.toHaveBeenCalled()
  })

  it('封面与原图成对发给换封面的入口, 默认不带立即删除', async () => {
    expect(
      await applyRewriteBannerChange(7, { image, discardOld: false })
    ).toEqual([])

    expect(fetchFormData).toHaveBeenCalledTimes(1)
    const [url, form] = fetchFormData.mock.calls[0] as [string, FormData]
    expect(url).toBe('/game/banner')
    expect(form.get('gameId')).toBe('7')
    expect(await textOf(form, 'image')).toBe('cropped')
    expect(await textOf(form, 'imageOriginal')).toBe('original')
    expect(form.has('discardOld')).toBe(false)
  })

  it('勾了立即删除旧封面时带上 discardOld', async () => {
    await applyRewriteBannerChange(7, { image, discardOld: true })

    const form = fetchFormData.mock.calls[0][1] as FormData
    expect(form.get('discardOld')).toBe('true')
  })

  it('没换成时回一条提示', async () => {
    fetchFormData.mockResolvedValue('这个 Galgame 不存在')

    expect(
      await applyRewriteBannerChange(7, { image, discardOld: false })
    ).toEqual(['封面图片更换失败: 这个 Galgame 不存在'])
  })
})
