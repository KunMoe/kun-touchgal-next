import { beforeEach, describe, expect, it, vi } from 'vitest'

// localforage 的替身: 一张内存里的表
const stored = vi.hoisted(() => new Map<string, unknown>())

vi.mock('localforage', () => ({
  default: {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: unknown) => {
      stored.set(key, value)
      return value
    },
    removeItem: async (key: string) => {
      stored.delete(key)
    }
  }
}))

import {
  clearScreenshotDraft,
  queueScreenshotDraftStep,
  readScreenshotDraft,
  settleScreenshotDraft,
  writeScreenshotDraft
} from '../screenshotDraft'

const imageA = new Blob(['A'])
const imageB = new Blob(['B'])

// 按内容认: 两个 Blob 在 toEqual 眼里没有区别
const contents = (images: Blob[]) =>
  Promise.all(images.map((image) => image.text()))

// 一步「先编码、再写」的改动: 编码什么时候完成由用例放行
const encodingStep = (images: Blob[]) => {
  let finishEncoding = () => {}
  const encoded = new Promise<void>((resolve) => {
    finishEncoding = resolve
  })
  const step = queueScreenshotDraftStep(async () => {
    await encoded
    await writeScreenshotDraft(images)
  })
  return { step, finishEncoding }
}

beforeEach(() => {
  stored.clear()
})

describe('建档页的截图草稿', () => {
  it('提交时取到的是还在编码的那几张都写进去之后的一份', async () => {
    const first = encodingStep([imageA])
    const second = encodingStep([imageA, imageB])

    // 点发布时两张都还没编好
    const settled = settleScreenshotDraft()
    expect(await readScreenshotDraft()).toEqual([])

    first.finishEncoding()
    second.finishEncoding()

    expect(await contents(await settled)).toEqual(['A', 'B'])
  })

  it('清空排在还在途的改动后面, 清完不会再被写回来', async () => {
    const pending = encodingStep([imageA])

    const cleared = clearScreenshotDraft()
    pending.finishEncoding()
    await cleared

    expect(await readScreenshotDraft()).toEqual([])
  })

  it('失败的一步只报给发起它的那一处, 排在后面的照常执行', async () => {
    const failed = queueScreenshotDraftStep(async () => {
      throw new Error('图片解不开')
    })
    const next = queueScreenshotDraftStep(() => writeScreenshotDraft([imageB]))

    await expect(failed).rejects.toThrow('图片解不开')
    await next
    expect(await contents(await settleScreenshotDraft())).toEqual(['B'])
  })
})
