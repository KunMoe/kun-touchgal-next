import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getKvMock, setKvMock, sendKunEmailMock } = vi.hoisted(() => ({
  getKvMock: vi.fn(),
  setKvMock: vi.fn(),
  sendKunEmailMock: vi.fn()
}))

vi.mock('~/lib/redis', () => ({ getKv: getKvMock, setKv: setKvMock }))
vi.mock('~/app/api/utils/sendKunEmail', () => ({
  sendKunEmail: sendKunEmailMock
}))

import { kunMoyuMoe } from '~/config/moyu-moe'
import { sendVerificationCodeEmail } from '~/app/api/utils/sendVerificationCodeEmail'

const EMAIL = 'someone@example.com'
const headers = new Headers({ 'x-real-ip': '203.0.113.8' })

describe('sendVerificationCodeEmail', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    getKvMock.mockResolvedValue(null)
    setKvMock.mockResolvedValue(undefined)
    sendKunEmailMock.mockResolvedValue(undefined)
  })

  it('主题、HTML 正文与纯文本正文里是存进 Redis 的同一个验证码', async () => {
    await sendVerificationCodeEmail(headers, EMAIL, 'register')

    const code = setKvMock.mock.calls.find(([key]) => key === EMAIL)?.[1]
    expect(code).toMatch(/^[0-9A-Z]{7}$/)

    const [payload] = sendKunEmailMock.mock.calls[0]
    expect(payload.to).toEqual([EMAIL])
    expect(payload.subject).toBe(
      `${code} 是您的 ${kunMoyuMoe.titleShort} 验证码`
    )
    expect(payload.html_body).toContain(code)
    expect(payload.plain_body).toContain(code)
  })

  it('冷却期内不发信, 也不换验证码', async () => {
    getKvMock.mockResolvedValue('1')

    const result = await sendVerificationCodeEmail(headers, EMAIL, 'reset')

    expect(result).toBe('您发送邮件的频率太快了, 请 60 秒后重试')
    expect(setKvMock).not.toHaveBeenCalled()
    expect(sendKunEmailMock).not.toHaveBeenCalled()
  })
})
