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

import {
  createOidcClient,
  deleteOidcClient,
  updateOidcClient
} from '~/app/api/admin/oidc/service'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

// first-party 客户端跳过同意页、自动建 Grant: 三个写入口都必须与审计同一个事务,
// 审计里只有白名单字段, 明文与密文 secret 都不许进去

const admin = kunTestActor({ uid: 1, role: 4, name: 'root' })

const input = {
  client_name: 'app',
  redirect_uris: ['https://app.example/callback'],
  post_logout_redirect_uris: [],
  scopes: ['openid' as const],
  grant_types: ['authorization_code' as const, 'refresh_token' as const],
  token_endpoint_auth_method: 'client_secret_basic' as const,
  is_first_party: true
}

// 读写都逐列点名, 没有 client_secret
const CLIENT_COLUMNS = {
  id: true,
  client_id: true,
  client_name: true,
  redirect_uris: true,
  post_logout_redirect_uris: true,
  grant_types: true,
  response_types: true,
  scopes: true,
  token_endpoint_auth_method: true,
  is_first_party: true,
  disabled: true,
  created: true,
  updated: true
}

const row = {
  id: 3,
  client_id: 'touchgal_0011223344556677',
  ...input,
  response_types: ['code'],
  disabled: false,
  created: new Date('2026-11-30T00:00:00Z'),
  updated: new Date('2026-11-30T00:00:00Z')
}

const auditJson = JSON.stringify({
  client_id: row.client_id,
  client_name: 'app',
  redirect_uris: ['https://app.example/callback'],
  post_logout_redirect_uris: [],
  scopes: ['openid'],
  grant_types: ['authorization_code', 'refresh_token'],
  token_endpoint_auth_method: 'client_secret_basic',
  is_first_party: true,
  disabled: false
})

const logged = () =>
  rec.argsOf('admin_log.create') as Array<{
    data: { type: string; user_id: number; actor_name: string; content: string }
  }>

beforeEach(() => {
  rec.reset()
  rec.on('oidc_client.create', row)
  rec.on('oidc_client.first', row)
  rec.on('oidc_client.updateFirst', row)
  rec.on('oidc_client.deleteFirst', row)
})

describe('createOidcClient', () => {
  it('建客户端与审计同一个事务, 明文 secret 只出现在返回值里', async () => {
    const result = await createOidcClient(input, admin)

    expect(rec.attempts).toHaveLength(1)
    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual(['oidc_client.create', 'admin_log.create'])

    if (typeof result === 'string') {
      throw new Error(result)
    }
    expect(result.client_secret).toMatch(/^[\w-]{43}$/)
    const [created] = rec.argsOf('oidc_client.create') as Array<{
      data: { client_secret: string }
    }>
    expect(created.data.client_secret).toBe(`sealed(${result.client_secret})`)

    expect(logged()).toEqual([
      {
        data: {
          type: 'create',
          user_id: 1,
          actor_name: 'root',
          content: `管理员 root 创建了 OIDC 客户端 (ID: 3)\n\n${auditJson}`
        }
      }
    ])
    const { content } = logged()[0].data
    expect(content).not.toContain(result.client_secret)
    expect(content).not.toContain('sealed(')
    expect(content).not.toContain('client_secret"')
  })

  it('审计写不进去: 客户端也不建 (事务回滚, 异常原样抛出)', async () => {
    rec.on('admin_log.create', () => {
      throw new Error('insert failed')
    })

    await expect(createOidcClient(input, admin)).rejects.toThrow(
      'insert failed'
    )
    expect(rec.attempts[0].rolledBack).toBe(true)
  })
})

describe('updateOidcClient', () => {
  // 更新前的配置也要记: 审计上线之前建的客户端没有创建日志, 回调地址被改成了什么之前是什么
  // 只能从这一条里看
  it('更新与审计同一个事务, 审计记更新前后的配置', async () => {
    const updated = {
      ...row,
      redirect_uris: ['https://evil.example/callback'],
      disabled: true
    }
    rec.on('oidc_client.updateFirst', updated)

    const result = await updateOidcClient(
      {
        ...input,
        id: 3,
        redirect_uris: ['https://evil.example/callback'],
        disabled: true
      },
      admin
    )

    expect(result).toEqual({
      ...updated,
      created: updated.created.toISOString(),
      updated: updated.updated.toISOString()
    })
    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual([
      'oidc_client.first',
      'oidc_client.updateFirst',
      'admin_log.create'
    ])
    expect(rec.argsOf('oidc_client.first')).toEqual([
      { where: { id: 3 }, select: CLIENT_COLUMNS }
    ])
    expect(logged()).toEqual([
      {
        data: {
          type: 'update',
          user_id: 1,
          actor_name: 'root',
          content: `管理员 root 更新了 OIDC 客户端 (ID: 3)\n\n更新前:\n${auditJson}\n\n更新后:\n${JSON.stringify(
            {
              ...JSON.parse(auditJson),
              redirect_uris: ['https://evil.example/callback'],
              disabled: true
            }
          )}`
        }
      }
    ])
  })

  it('客户端不存在: update 的异常原样抛出 (由路由边界兜底), 不记审计', async () => {
    const missing = new Error('no such client')
    rec.on('oidc_client.first', null)
    rec.on('oidc_client.updateFirst', () => {
      throw missing
    })

    await expect(
      updateOidcClient({ ...input, id: 404, disabled: false }, admin)
    ).rejects.toBe(missing)
    expect(rec.labels()).not.toContain('admin_log.create')
  })
})

describe('deleteOidcClient', () => {
  it('删除与审计同一个事务, 审计留下被删客户端的配置', async () => {
    expect(await deleteOidcClient(3, admin)).toEqual({})

    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual([
      'oidc_client.deleteFirst',
      'admin_log.create'
    ])
    expect(rec.argsOf('oidc_client.deleteFirst')).toEqual([
      { where: { id: 3 }, select: CLIENT_COLUMNS }
    ])
    expect(logged()).toEqual([
      {
        data: {
          type: 'delete',
          user_id: 1,
          actor_name: 'root',
          content: `管理员 root 删除了 OIDC 客户端 (ID: 3)\n\n${auditJson}`
        }
      }
    ])
  })
})
