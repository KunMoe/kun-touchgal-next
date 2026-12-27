import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isKunChunkLoadError, kunRetryChunkLoad } from '~/utils/kunChunkLoad'

const chunkLoadError = () => {
  const error = new Error('Failed to load chunk /_next/static/chunks/a.js')
  error.name = 'ChunkLoadError'
  return error
}

describe('isKunChunkLoadError', () => {
  it('只认打包器运行时抛的分块错误', () => {
    expect(isKunChunkLoadError(chunkLoadError())).toBe(true)
    expect(isKunChunkLoadError(new Error('boom'))).toBe(false)
    expect(isKunChunkLoadError('ChunkLoadError')).toBe(false)
    expect(isKunChunkLoadError(null)).toBe(false)
  })
})

describe('kunRetryChunkLoad', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('取到了就不再取', async () => {
    const load = vi.fn().mockResolvedValue('module')

    await expect(kunRetryChunkLoad(load)).resolves.toBe('module')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('第一次没取到, 隔一秒再取一次', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(chunkLoadError())
      .mockResolvedValue('module')
    const loaded = kunRetryChunkLoad(load)

    await vi.advanceTimersByTimeAsync(999)
    expect(load).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)

    await expect(loaded).resolves.toBe('module')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('两次都没取到就抛出, 不一直取', async () => {
    const error = chunkLoadError()
    const load = vi.fn().mockRejectedValue(error)
    const loaded = expect(kunRetryChunkLoad(load)).rejects.toBe(error)

    await vi.runAllTimersAsync()
    await loaded
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('模块求值时抛的错原样抛出, 不重来', async () => {
    const error = new Error('boom')
    const load = vi.fn().mockRejectedValue(error)

    await expect(kunRetryChunkLoad(load)).rejects.toBe(error)
    expect(load).toHaveBeenCalledTimes(1)
  })
})
