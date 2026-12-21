import { beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))
vi.mock('~/utils/kunFetch', () => ({ kunFetchGet: fetchMock }))

import { loadModerationStatus } from '../useModerationPending'

beforeEach(() => {
  fetchMock.mockReset()
})

describe('loadModerationStatus', () => {
  it('同时来的两次读取只发一个请求, 拿到同一份应答', async () => {
    const status = { avatarPending: true, bioPending: false }
    fetchMock.mockResolvedValue(status)

    const results = await Promise.all([
      loadModerationStatus(),
      loadModerationStatus()
    ])

    expect(results).toEqual([status, status])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('应答落地之后不留结果, 失败也一样: 下一次重新读', async () => {
    fetchMock.mockResolvedValueOnce('网络连接失败, 请检查网络后重试')
    await loadModerationStatus()

    const status = { avatarPending: false, bioPending: true }
    fetchMock.mockResolvedValueOnce(status)
    expect(await loadModerationStatus()).toEqual(status)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
