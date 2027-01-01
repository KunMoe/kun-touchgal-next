import { describe, expect, it } from 'vitest'
import {
  formatMediaBytes,
  planScreenshotBatch,
  screenshotQuotaTone
} from '../editMediaUtils'

describe('formatMediaBytes', () => {
  it('按字节、KB、MB 格式化文件体积', () => {
    expect(formatMediaBytes(0)).toBe('0 B')
    expect(formatMediaBytes(-10)).toBe('0 B')
    expect(formatMediaBytes(Number.NaN)).toBe('0 B')
    expect(formatMediaBytes(512)).toBe('512 B')
    expect(formatMediaBytes(1024)).toBe('1 KB')
    expect(formatMediaBytes(350 * 1024)).toBe('350 KB')
    expect(formatMediaBytes(1.5 * 1024 * 1024)).toBe('1.50 MB')
  })
})

describe('planScreenshotBatch', () => {
  it('剩余名额足够时全部接收', () => {
    expect(planScreenshotBatch(5, 10, 20)).toEqual({
      acceptedCount: 5,
      droppedCount: 0
    })
  })

  it('超出剩余名额时截断并报出被忽略张数', () => {
    expect(planScreenshotBatch(5, 18, 20)).toEqual({
      acceptedCount: 2,
      droppedCount: 3
    })
  })

  it('已满或超出上限时全部忽略', () => {
    expect(planScreenshotBatch(3, 20, 20)).toEqual({
      acceptedCount: 0,
      droppedCount: 3
    })
    expect(planScreenshotBatch(3, 22, 20)).toEqual({
      acceptedCount: 0,
      droppedCount: 3
    })
  })

  it('输入非正数时返回零', () => {
    expect(planScreenshotBatch(0, 5, 20)).toEqual({
      acceptedCount: 0,
      droppedCount: 0
    })
  })
})

describe('screenshotQuotaTone', () => {
  it('区分正常、临近上限与已满三种状态', () => {
    expect(screenshotQuotaTone(0, 20)).toBe('normal')
    expect(screenshotQuotaTone(16, 20)).toBe('normal')
    expect(screenshotQuotaTone(17, 20)).toBe('near')
    expect(screenshotQuotaTone(19, 20)).toBe('near')
    expect(screenshotQuotaTone(20, 20)).toBe('full')
    expect(screenshotQuotaTone(21, 20)).toBe('full')
  })
})
