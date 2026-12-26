import { beforeEach, describe, expect, it, vi } from 'vitest'

const { afterTasks, findUserMock, sendMock } = vi.hoisted(() => ({
  afterTasks: [] as (() => Promise<void>)[],
  findUserMock: vi.fn(),
  sendMock: vi.fn()
}))

vi.mock('next/server', () => ({
  after: (task: () => Promise<void>) => {
    afterTasks.push(task)
  }
}))
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    user: { first: findUserMock }
  })
)
vi.mock('~/server/mail/sendKunEmail', () => ({ sendKunEmail: sendMock }))
vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

import { renderSecurityNotice } from '~/constants/email/security-notice'
import { kunLog } from '~/lib/log.server'
import { scheduleSecurityNotice } from '~/server/mail/securityNotice'

const runAfterTasks = async () => {
  for (const task of afterTasks.splice(0)) {
    await task()
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  afterTasks.length = 0
  findUserMock.mockResolvedValue({ email: 'current@example.com' })
})

describe('scheduleSecurityNotice', () => {
  it('只登记到 after, 应答之前不查收件人也不发信', () => {
    scheduleSecurityNotice(7, 'password-changed')

    expect(afterTasks).toHaveLength(1)
    expect(findUserMock).not.toHaveBeenCalled()
    expect(sendMock).not.toHaveBeenCalled()
  })

  it('不传地址: 发到账号当前的邮箱', async () => {
    scheduleSecurityNotice(7, 'password-changed')
    await runAfterTasks()

    expect(findUserMock).toHaveBeenCalledWith({
      where: { id: 7 },
      select: { email: true }
    })
    const { subject, html, plain } = renderSecurityNotice('password-changed')
    expect(sendMock.mock.calls).toEqual([
      [
        {
          to: ['current@example.com'],
          subject,
          tag: 'security-notice',
          html_body: html,
          plain_body: plain
        }
      ]
    ])
  })

  it('传了地址: 发到那个地址, 不读账号当前的邮箱', async () => {
    scheduleSecurityNotice(7, 'admin-credentials-changed', 'before@example.com')
    await runAfterTasks()

    expect(findUserMock).not.toHaveBeenCalled()
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: ['before@example.com'] })
    )
  })

  it('账号已经不在了: 不发信', async () => {
    findUserMock.mockResolvedValue(null)

    scheduleSecurityNotice(7, 'password-changed')
    await runAfterTasks()

    expect(sendMock).not.toHaveBeenCalled()
  })

  it('查收件人时库出错: 记日志, 不往外抛', async () => {
    const error = new Error('db down')
    findUserMock.mockRejectedValue(error)

    scheduleSecurityNotice(7, 'password-changed')
    await expect(runAfterTasks()).resolves.toBeUndefined()

    expect(kunLog).toHaveBeenCalledWith(
      'email.send_failed',
      { tag: 'security-notice' },
      error
    )
  })
})
