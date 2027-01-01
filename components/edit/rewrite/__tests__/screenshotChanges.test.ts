import { beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchDelete, fetchFormData } = vi.hoisted(() => ({
  fetchDelete: vi.fn(),
  fetchFormData: vi.fn()
}))

vi.mock('~/utils/kunFetch', () => ({
  kunFetchDelete: fetchDelete,
  kunFetchFormData: fetchFormData
}))

import {
  NO_REWRITE_SCREENSHOT_CHANGES,
  applyRewriteScreenshotChanges,
  countRewriteScreenshotChanges,
  countRewriteScreenshots
} from '../screenshotChanges'

const imageA = new Blob(['A'])
const imageB = new Blob(['B'])

// 每次请求记一笔, 看得出先后
const calls: string[] = []

beforeEach(() => {
  vi.resetAllMocks()
  calls.length = 0
  fetchDelete.mockImplementation(
    async (_url: string, query: { screenshotId: number }) => {
      calls.push(`delete ${query.screenshotId}`)
      return { screenshots: [] }
    }
  )
  // FormData 取回来的是包了一层的 File, 按内容认
  fetchFormData.mockImplementation(async (_url: string, form: FormData) => {
    calls.push(`add ${await (form.get('image') as Blob).text()}`)
    return { screenshots: [] }
  })
})

describe('重写页还没提交的截图改动', () => {
  it('按删掉的与新添的数出提交之后的张数', () => {
    const changes = {
      removeIds: [3, 5],
      added: [{ key: 0, image: imageA }]
    }

    expect(countRewriteScreenshotChanges(changes)).toBe(3)
    expect(countRewriteScreenshots(20, changes)).toBe(19)
    expect(countRewriteScreenshotChanges(NO_REWRITE_SCREENSHOT_CHANGES)).toBe(0)
  })

  it('没有改动时不发请求', async () => {
    expect(
      await applyRewriteScreenshotChanges(7, NO_REWRITE_SCREENSHOT_CHANGES)
    ).toEqual([])
    expect(fetchDelete).not.toHaveBeenCalled()
    expect(fetchFormData).not.toHaveBeenCalled()
  })

  // 满员的游戏「删一张、添一张」: 先添会撞上张数上限
  it('先删后加, 新图按添加的先后一张一张传', async () => {
    const failures = await applyRewriteScreenshotChanges(7, {
      removeIds: [3, 5],
      added: [
        { key: 0, image: imageA },
        { key: 1, image: imageB }
      ]
    })

    expect(failures).toEqual([])
    expect(calls).toEqual(['delete 3', 'delete 5', 'add A', 'add B'])
    expect(fetchDelete).toHaveBeenCalledWith('/game/screenshot', {
      gameId: 7,
      screenshotId: 3
    })
    const form = fetchFormData.mock.calls[0][1] as FormData
    expect(form.get('gameId')).toBe('7')
  })

  it('没成的那几处各回一条提示, 其余的照常发', async () => {
    fetchDelete.mockResolvedValueOnce('这张截图不存在, 可能已经被删除')
    fetchFormData.mockResolvedValueOnce({ screenshots: [] })
    fetchFormData.mockResolvedValueOnce('一个游戏最多 20 张截图')

    const failures = await applyRewriteScreenshotChanges(7, {
      removeIds: [3, 5],
      added: [
        { key: 0, image: imageA },
        { key: 1, image: imageB }
      ]
    })

    expect(failures).toEqual([
      '游戏截图删除失败: 这张截图不存在, 可能已经被删除',
      '第 2 张新截图上传失败: 一个游戏最多 20 张截图'
    ])
    expect(fetchDelete).toHaveBeenCalledTimes(2)
    expect(fetchFormData).toHaveBeenCalledTimes(2)
  })
})
