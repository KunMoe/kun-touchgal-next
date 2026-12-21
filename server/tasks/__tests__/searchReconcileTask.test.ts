import { beforeEach, describe, expect, it, vi } from 'vitest'

const { reconcileMock, getMeiliClientMock } = vi.hoisted(() => ({
  reconcileMock: vi.fn(),
  getMeiliClientMock: vi.fn()
}))

vi.mock('~/server/search/reconcile', () => ({
  reconcileSearchIndex: reconcileMock
}))
vi.mock('~/lib/meilisearch', () => ({ getMeiliClient: getMeiliClientMock }))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import { searchReconcileJob } from '~/server/tasks/searchReconcileTask'

const stop = new AbortController()
const ctx = {
  signal: stop.signal,
  cancelSignal: new AbortController().signal,
  progress: vi.fn()
}

beforeEach(() => {
  vi.mocked(kunLog).mockClear()
  getMeiliClientMock.mockReset().mockReturnValue({})
  reconcileMock
    .mockReset()
    .mockResolvedValue({ total: 3, missing: 1, extra: 0, stale: 2 })
})

describe('searchReconcileJob', () => {
  // 对账按批报进度, 停滞上限用默认值 (lease.ts 的 DEFAULT_LEASE_STALL_MS), 不再单独放宽
  it('持对账的租约, 停滞上限用默认值', () => {
    expect(searchReconcileJob.lease).toEqual({ key: 'search:reconcile:lock' })
  })

  it('把作业的 signal 与 progress 交给对账, 做完记一条汇总', async () => {
    await searchReconcileJob.run(ctx)

    expect(reconcileMock).toHaveBeenCalledExactlyOnceWith({
      signal: ctx.signal,
      progress: ctx.progress
    })
    expect(kunLog).toHaveBeenCalledExactlyOnceWith(
      'search.reconcile_finished',
      { total: 3, missing: 1, extra: 0, stale: 2 }
    )
  })

  it('中途被叫停时把 signal 的 reason 抛给作业层, 不记汇总', async () => {
    const reason = new Error('关停')
    reconcileMock.mockRejectedValue(reason)

    await expect(searchReconcileJob.run(ctx)).rejects.toBe(reason)
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('没配置 Meilisearch 时什么都不做', async () => {
    getMeiliClientMock.mockReturnValue(null)

    await searchReconcileJob.run(ctx)

    expect(reconcileMock).not.toHaveBeenCalled()
    expect(kunLog).not.toHaveBeenCalled()
  })
})
