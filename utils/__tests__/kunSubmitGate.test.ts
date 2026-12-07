import { describe, expect, it, vi } from 'vitest'
import { createKunSubmitGate, runKunSubmit } from '../kunSubmitGate'

const submitEvent = (own = true) => {
  const currentTarget = { tag: 'form' }
  return {
    target: own ? currentTarget : { tag: 'inner-form' },
    currentTarget,
    preventDefault: vi.fn()
  }
}

const deferred = () => {
  let resolve!: () => void
  let reject!: (error: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const handlers = (onSubmit: () => void | Promise<void>, isPending = false) => ({
  isPending,
  onSubmit: vi.fn(onSubmit),
  onPendingChange: vi.fn(),
  onError: vi.fn()
})

describe('createKunSubmitGate', () => {
  it('进得去一次, 离开之前再进不去', () => {
    const gate = createKunSubmitGate()

    expect(gate.busy).toBe(false)
    expect(gate.tryEnter()).toBe(true)
    expect(gate.busy).toBe(true)
    expect(gate.tryEnter()).toBe(false)
    gate.leave()
    expect(gate.busy).toBe(false)
    expect(gate.tryEnter()).toBe(true)
  })
})

describe('runKunSubmit', () => {
  it('恒 preventDefault, 处理函数拿到事件', async () => {
    const gate = createKunSubmitGate()
    const event = submitEvent()
    const options = handlers(() => {})

    await runKunSubmit(gate, event, options)

    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(options.onSubmit).toHaveBeenCalledWith(event)
  })

  it('置位早于第一个 await: 同一轮里的第二次提交被丢弃', async () => {
    const gate = createKunSubmitGate()
    const pending = deferred()
    const options = handlers(() => pending.promise)

    const first = runKunSubmit(gate, submitEvent(), options)
    const secondEvent = submitEvent()
    const second = runKunSubmit(gate, secondEvent, options)

    expect(options.onSubmit).toHaveBeenCalledTimes(1)
    // 被丢弃的那次也不许落到浏览器的默认提交
    expect(secondEvent.preventDefault).toHaveBeenCalledTimes(1)

    pending.resolve()
    await Promise.all([first, second])
    expect(gate.busy).toBe(false)

    await runKunSubmit(gate, submitEvent(), options)
    expect(options.onSubmit).toHaveBeenCalledTimes(2)
  })

  it('返回 Promise 的处理函数: 在途从开始报到结束', async () => {
    const gate = createKunSubmitGate()
    const pending = deferred()
    const options = handlers(() => pending.promise)

    const run = runKunSubmit(gate, submitEvent(), options)
    expect(options.onPendingChange.mock.calls).toEqual([[true]])
    expect(gate.busy).toBe(true)

    pending.resolve()
    await run
    expect(options.onPendingChange.mock.calls).toEqual([[true], [false]])
  })

  it('同步的处理函数不报在途, 做完即可再提交', async () => {
    const gate = createKunSubmitGate()
    const options = handlers(() => {})

    await runKunSubmit(gate, submitEvent(), options)
    await runKunSubmit(gate, submitEvent(), options)

    expect(options.onPendingChange).not.toHaveBeenCalled()
    expect(options.onSubmit).toHaveBeenCalledTimes(2)
  })

  it('处理函数 reject: 交给 onError, 守卫照样复位', async () => {
    const gate = createKunSubmitGate()
    const error = new Error('boom')
    const options = handlers(() => Promise.reject(error))

    await runKunSubmit(gate, submitEvent(), options)

    expect(options.onError).toHaveBeenCalledWith(error)
    expect(options.onPendingChange.mock.calls).toEqual([[true], [false]])
    expect(gate.busy).toBe(false)
    expect(gate.tryEnter()).toBe(true)
  })

  it('处理函数同步抛错: 交给 onError, 守卫照样复位', async () => {
    const gate = createKunSubmitGate()
    const error = new Error('boom')
    const options = handlers(() => {
      throw error
    })

    await runKunSubmit(gate, submitEvent(), options)

    expect(options.onError).toHaveBeenCalledWith(error)
    expect(options.onPendingChange).not.toHaveBeenCalled()
    expect(gate.busy).toBe(false)
  })

  it('调用方说还在途时丢弃这次提交, 不占守卫', async () => {
    const gate = createKunSubmitGate()
    const event = submitEvent()
    const options = handlers(() => {}, true)

    await runKunSubmit(gate, event, options)

    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(options.onSubmit).not.toHaveBeenCalled()
    expect(gate.busy).toBe(false)
  })

  it('从 portal 冒泡上来的子表单提交: 不处理, 也不替它 preventDefault', async () => {
    const gate = createKunSubmitGate()
    const event = submitEvent(false)
    const options = handlers(() => {})

    await runKunSubmit(gate, event, options)

    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(options.onSubmit).not.toHaveBeenCalled()
    expect(gate.busy).toBe(false)
  })
})
