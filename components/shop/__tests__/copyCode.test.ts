import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn()
}))

vi.mock('react-hot-toast', () => ({
  default: { success: toastSuccessMock, error: toastErrorMock }
}))

import { SHOP_COPY_FAILURE, SHOP_COPY_SUCCESS, copyShopCode } from '../copyCode'

const CODE = 'ABCD-1234-%40-EFGH'

describe('copyShopCode', () => {
  const writeTextMock = vi.fn()

  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('navigator', { clipboard: { writeText: writeTextMock } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('原样写进剪贴板, 提示里不带码本身', async () => {
    writeTextMock.mockResolvedValue(undefined)
    copyShopCode(CODE)
    expect(writeTextMock).toHaveBeenCalledWith(CODE)
    await vi.waitFor(() => expect(toastSuccessMock).toHaveBeenCalled())
    expect(toastSuccessMock).toHaveBeenCalledWith(SHOP_COPY_SUCCESS)
    expect(JSON.stringify(toastSuccessMock.mock.calls)).not.toContain(CODE)
    expect(toastErrorMock).not.toHaveBeenCalled()
  })

  it('写入被拒时提示手动复制', async () => {
    writeTextMock.mockRejectedValue(new Error('denied'))
    copyShopCode(CODE)
    await vi.waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith(SHOP_COPY_FAILURE)
    )
    expect(toastSuccessMock).not.toHaveBeenCalled()
  })

  it('没有剪贴板 API (非安全上下文) 时提示手动复制, 不抛错', () => {
    vi.stubGlobal('navigator', {})
    expect(() => copyShopCode(CODE)).not.toThrow()
    expect(toastErrorMock).toHaveBeenCalledWith(SHOP_COPY_FAILURE)
  })
})
