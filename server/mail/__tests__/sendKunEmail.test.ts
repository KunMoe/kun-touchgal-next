import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { kunLog } from '~/lib/log.server'
import { sendKunEmail } from '~/server/mail/sendKunEmail'

const SEND_EMAIL_ERROR = '邮件发送失败, 请稍后重试'

const payload = {
  to: ['test@example.com'],
  subject: '测试邮件',
  tag: 'test-tag',
  html_body: '<p>html</p>',
  plain_body: 'plain'
}

const upstreamErrorBody =
  '{"status":"error","data":{"code":"InvalidServerAPIKey"}}'

describe('sendKunEmail', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    vi.mocked(kunLog).mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    fetchMock.mockReset()
  })

  it('returns undefined on success', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'success' })
    })

    const result = await sendKunEmail(payload)

    expect(result).toBeUndefined()
    expect(kunLog).not.toHaveBeenCalled()
  })

  it('passes a timeout signal to fetch', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'success' })
    })

    await sendKunEmail(payload)

    const [, init] = fetchMock.mock.calls[0]
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('posts to the relay under the configured base with the site name in From and the configured key', async () => {
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_HOST', 'https://relay.example.test')
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_PASSWORD', 'relay-key')
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_ACCOUNT', 'auth@example.test')
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_FROM', '鲲')
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'success' })
    })

    await sendKunEmail(payload)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://relay.example.test/api/v1/send/message')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'X-Server-API-Key': 'relay-key',
      Authorization: 'Bearer relay-key'
    })
    // 站名只在 From 里; 请求体不带 sender (toEqual 对多出来的键也报)
    expect(JSON.parse(init.body)).toEqual({
      from: '"鲲" <auth@example.test>',
      ...payload
    })
  })

  // 中继拿到的 from 要能被它的邮件库解析成一个地址: 实测 (Postal 所用的 mail gem 2.9.1) 不加引号时
  // 逗号把名字拆成两个地址, 引号里留着引号或反斜杠、或给已带显示名的地址再套一层时整个头原样发出
  it.each([
    [
      '鲲 Galgame 补丁',
      'auth@example.test',
      '"鲲 Galgame 补丁" <auth@example.test>'
    ],
    ['TouchGal, 鲲', 'auth@example.test', '"TouchGal, 鲲" <auth@example.test>'],
    ['a "b" \\ c', 'auth@example.test', '"a b c" <auth@example.test>'],
    ['  多行\n站名  ', 'auth@example.test', '"多行 站名" <auth@example.test>'],
    ['', 'auth@example.test', 'auth@example.test'],
    [' "" ', 'auth@example.test', 'auth@example.test'],
    ['鲲', 'TouchGal <auth@example.test>', 'TouchGal <auth@example.test>']
  ])(
    'writes From for site name %j and account %j as %j',
    async (name, account, from) => {
      vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_FROM', name)
      vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_ACCOUNT', account)
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status: 'success' })
      })

      await sendKunEmail(payload)

      const body = JSON.parse(fetchMock.mock.calls[0][1].body)
      expect(body.from).toBe(from)
      expect(body).not.toHaveProperty('sender')
    }
  )

  // 配置在 try 里读: 缺键与发不出去同样收场, 回固定文案、记一条, 不发请求
  it('returns a fixed message and logs when the email config is incomplete', async () => {
    vi.stubEnv('KUN_VISUAL_NOVEL_EMAIL_HOST', undefined)

    const result = await sendKunEmail(payload)

    expect(result).toBe(SEND_EMAIL_ERROR)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(kunLog).toHaveBeenCalledWith(
      'email.send_failed',
      { tag: 'test-tag' },
      expect.objectContaining({ name: 'KunEnvError' })
    )
  })

  // 中继的原始响应体可能带收件地址: 只释放, 不读也不记
  it('returns a fixed message and logs when the response is not ok', async () => {
    const cancel = vi.fn(async () => undefined)
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      body: { cancel },
      text: async () => upstreamErrorBody
    })

    const result = await sendKunEmail(payload)

    expect(result).toBe(SEND_EMAIL_ERROR)
    expect(result).not.toContain('InvalidServerAPIKey')
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(kunLog).toHaveBeenCalledTimes(1)
    expect(kunLog).toHaveBeenCalledWith('email.send_failed', {
      tag: 'test-tag',
      status: 401
    })
  })

  it('returns a fixed message and logs when the relay reports an error status', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'error', data: { code: 'NoRecipients' } })
    })

    const result = await sendKunEmail(payload)

    expect(result).toBe(SEND_EMAIL_ERROR)
    expect(result).not.toContain('NoRecipients')
    expect(kunLog).toHaveBeenCalledWith('email.send_failed', {
      tag: 'test-tag',
      relayStatus: 'error',
      relayCode: 'NoRecipients'
    })
  })

  it('logs only a string relay code, never the relay message', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'error',
        data: { code: 42, message: 'test@example.com rejected' }
      })
    })

    const result = await sendKunEmail(payload)

    expect(result).toBe(SEND_EMAIL_ERROR)
    expect(kunLog).toHaveBeenCalledTimes(1)
    expect(vi.mocked(kunLog).mock.calls[0]).toEqual([
      'email.send_failed',
      { tag: 'test-tag', relayStatus: 'error', relayCode: undefined }
    ])
    expect(JSON.stringify(vi.mocked(kunLog).mock.calls[0])).not.toContain(
      'test@example.com'
    )
  })

  it('returns a fixed message and logs when fetch rejects', async () => {
    const error = new TypeError('fetch failed')
    fetchMock.mockRejectedValue(error)

    const result = await sendKunEmail(payload)

    expect(result).toBe(SEND_EMAIL_ERROR)
    expect(kunLog).toHaveBeenCalledWith(
      'email.send_failed',
      { tag: 'test-tag' },
      error
    )
  })

  it('returns a fixed message when the response body is not valid JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token')
      }
    })

    const result = await sendKunEmail(payload)

    expect(result).toBe(SEND_EMAIL_ERROR)
    expect(kunLog).toHaveBeenCalledWith(
      'email.send_failed',
      { tag: 'test-tag' },
      expect.any(SyntaxError)
    )
  })
})
