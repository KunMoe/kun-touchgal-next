import { beforeEach, describe, expect, it, vi } from 'vitest'

const { hdelMock } = vi.hoisted(() => ({ hdelMock: vi.fn() }))

vi.mock('~/lib/redis', () => ({
  redis: { hdel: hdelMock },
  runRedisCommand: (command: () => Promise<unknown>) => command()
}))

import { acknowledgeGameViewBufferEntries } from '~/server/game/views/buffer'

const PENDING = 'kun:touchgal:views:buffer:pending'

describe('acknowledgeGameViewBufferEntries 按字段 ack', () => {
  beforeEach(() => {
    hdelMock.mockReset().mockResolvedValue(1)
  })

  it('非 pending key 抛错且不发命令（防误删错 key）', async () => {
    await expect(
      acknowledgeGameViewBufferEntries('kun:touchgal:views:buffer', ['a'])
    ).rejects.toThrow('Invalid game view buffer pending key')
    expect(hdelMock).not.toHaveBeenCalled()
  })

  it('空 uniqueIds 早返回，不发 HDEL（避免 ioredis 空字段报错）', async () => {
    await acknowledgeGameViewBufferEntries(PENDING, [])
    expect(hdelMock).not.toHaveBeenCalled()
  })

  it('正常按字段 HDEL 摘除本批', async () => {
    await acknowledgeGameViewBufferEntries(PENDING, ['a', 'b', 'c'])
    expect(hdelMock).toHaveBeenCalledWith(PENDING, 'a', 'b', 'c')
  })
})
