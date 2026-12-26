import { beforeEach, describe, expect, it, vi } from 'vitest'

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)

vi.mock('~/prisma/index', () => rec.module)
vi.mock('~/lib/oidc/secret', () => ({
  encryptClientSecret: (secret: string) => `sealed(${secret})`
}))

import { resetOidcClientSecret } from '../service'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

const admin = kunTestActor({ uid: 1, role: 4, name: 'root' })

const CLIENT_ID = 'touchgal_0011223344556677'

beforeEach(() => {
  rec.reset()
  rec.on('oidc_client.updateFirst', {
    client_id: CLIENT_ID,
    client_name: 'app'
  })
})

describe('resetOidcClientSecret', () => {
  it('只改 client_secret 一列, 明文只出现在返回值里', async () => {
    const result = await resetOidcClientSecret(3, admin)

    if (typeof result === 'string') {
      throw new Error(result)
    }
    expect(result).toEqual({
      client_id: CLIENT_ID,
      client_secret: expect.stringMatching(/^[\w-]{43}$/)
    })
    expect(rec.argsOf('oidc_client.updateFirst')).toEqual([
      {
        where: { id: 3 },
        data: { client_secret: `sealed(${result.client_secret})` },
        select: { client_id: true, client_name: true }
      }
    ])
  })

  it('每次都是新的一把', async () => {
    expect(await resetOidcClientSecret(3, admin)).not.toEqual(
      await resetOidcClientSecret(3, admin)
    )
  })

  it('与审计同一个事务, 审计里没有明文与密文', async () => {
    const result = await resetOidcClientSecret(3, admin)

    expect(rec.attempts).toHaveLength(1)
    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual([
      'oidc_client.updateFirst',
      'admin_log.create'
    ])
    const logged = rec.argsOf('admin_log.create')
    expect(logged).toEqual([
      {
        data: {
          type: 'update',
          user_id: 1,
          actor_name: 'root',
          content: `管理员 root 重置了 OIDC 客户端「app」的密钥 (ID: 3, client_id: ${CLIENT_ID})`
        }
      }
    ])
    expect(JSON.stringify(logged)).not.toContain(
      (result as { client_secret: string }).client_secret
    )
  })

  it('审计写不进去: 密钥也不换 (事务回滚, 异常原样抛出)', async () => {
    rec.on('admin_log.create', () => {
      throw new Error('insert failed')
    })

    await expect(resetOidcClientSecret(3, admin)).rejects.toThrow(
      'insert failed'
    )
    expect(rec.attempts[0].rolledBack).toBe(true)
  })

  it('客户端已被删除: 返回业务错误, 不记审计', async () => {
    rec.on('oidc_client.updateFirst', null)

    expect(await resetOidcClientSecret(404, admin)).toBe(
      'OIDC 应用不存在或已被删除, 请刷新页面后重试'
    )
    expect(rec.labels()).not.toContain('admin_log.create')
  })
})
