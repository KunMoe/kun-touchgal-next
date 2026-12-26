import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'dotenv'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kun-oidc-env-'))
  vi.spyOn(process, 'cwd').mockReturnValue(dir)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.resetModules()
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

// 脚本一导入就执行, 每个用例导入一次
const run = async (env: string) => {
  const file = join(dir, '.env')
  writeFileSync(file, env)
  await import('~/scripts/generateOidcJwks')
  const content = readFileSync(file, 'utf-8')
  return { content, values: parse(content) }
}

const JWKS = JSON.stringify({ keys: [{ kty: 'RSA', kid: 'old-kid' }] })

describe('scripts/generateOidcJwks', () => {
  it('三个键都没有时各生成一个, 其余内容不动', async () => {
    const { content, values } = await run('FOO = \'bar\'\nOIDC_JWKS = ""\n')

    expect(content.startsWith("FOO = 'bar'\n")).toBe(true)
    const { keys } = JSON.parse(values.OIDC_JWKS) as {
      keys: Record<string, string>[]
    }
    expect(keys).toEqual([
      expect.objectContaining({
        kty: 'RSA',
        use: 'sig',
        alg: 'RS256',
        kid: expect.stringMatching(/^[\w-]{43}$/),
        d: expect.any(String)
      })
    ])
    expect(values.OIDC_COOKIE_KEYS.split(',')).toHaveLength(2)
    expect(values.OIDC_SECRET_ENC_KEY).toMatch(/^[\w-]{43}$/)
  })

  // 等号后面什么都不写的那种, 后面还跟着别的键
  it.each(['OIDC_COOKIE_KEYS = ""', 'OIDC_COOKIE_KEYS ='])(
    '只缺 cookie 密钥 (%s) 时不碰签名密钥与 KEK',
    async (blank) => {
      const { values } = await run(
        `${blank}\nOIDC_JWKS = '${JWKS}'\nOIDC_SECRET_ENC_KEY = 'old-kek'\n`
      )

      expect(values).toEqual({
        OIDC_COOKIE_KEYS: expect.stringMatching(/^[\w-]{36},[\w-]{36}$/),
        OIDC_JWKS: JWKS,
        OIDC_SECRET_ENC_KEY: 'old-kek'
      })
    }
  )

  it('只缺签名密钥时不碰 cookie 密钥与 KEK', async () => {
    const { values } = await run(
      "OIDC_COOKIE_KEYS = 'a,b'\nOIDC_SECRET_ENC_KEY = 'old-kek'\n"
    )

    expect(values).toEqual({
      OIDC_COOKIE_KEYS: 'a,b',
      OIDC_SECRET_ENC_KEY: 'old-kek',
      OIDC_JWKS: expect.stringContaining('"kid"')
    })
  })

  it('都有值时文件一个字节也不变', async () => {
    const env = `OIDC_JWKS = '${JWKS}'\nOIDC_COOKIE_KEYS = 'a,b'\nOIDC_SECRET_ENC_KEY = 'old-kek'\n`

    expect((await run(env)).content).toBe(env)
  })
})
