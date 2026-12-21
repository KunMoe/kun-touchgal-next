import { describe, expect, it } from 'vitest'
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  needsPasswordRehash,
  verifyPassword
} from '~/server/auth/algorithm'

// 期望值取自换成 crypto.argon2 之前的实现 (@noble/hashes 2.5.0 的 argon2idAsync), 代表库里的存量哈希:
// 对不上就是全站旧密码验不过。改实现时不要拿新实现的输出更新它们
const SALT = '00112233445566778899aabbccddeeff'
const VECTORS: {
  name: string
  password: string
  current: string
  legacy: string
}[] = [
  {
    name: 'ASCII',
    password: 'correct horse battery staple',
    current: 'b2492c002fe0029c9669ae753b68f994a84ac1add5c66caf614e8d0297555877',
    legacy: '27ca033402a141d2bc186a42c4842abe1dd0c52cd73210b978542b68b9d9f0ea'
  },
  {
    name: '多字节字符与 emoji',
    password: '鲲 Galgame パスワード🐳',
    current: '6cb9d2f78b22bfcdfc9c7f40c1a76669906691d2f3962053b5227169fc4097dc',
    legacy: 'c2e48728373774f4da4f6879cb8bb82b75cb9e8b8d4ac45c5abfd4e1b7bebe0f'
  },
  {
    name: '空密码',
    password: '',
    current: 'acfaeb144d194760abe0b58384290a76f55a57787519818b1a8d6074c096ac02',
    legacy: 'c695f360c19a374dc6cb362fa2fdd1845594ec4e430bfbdd2c180cbecc4e53ee'
  },
  {
    name: '孤立代理',
    password: 'a\ud800b',
    current: '686cc5586b665a64fce40d097fe60fb57b63a97cc5a94fbd07d61bf586964a65',
    legacy: '7f3e75c6a44d4d7333744bde296f2d91d6c1e0dac3887696a4695d4e19e83d11'
  }
]

const currentHash = (hash: string) =>
  `$argon2id$v=19$m=19456,t=2,p=1$${SALT}$${hash}`
const legacyHash = (hash: string) => `${SALT}:${hash}`

describe('存量哈希的已知向量', () => {
  it.each(VECTORS)(
    '现行参数 (m=19456, t=2, p=1): $name',
    async ({ password, current }) => {
      const stored = currentHash(current)
      await expect(verifyPassword(password, stored)).resolves.toBe(true)
      await expect(verifyPassword(`${password}x`, stored)).resolves.toBe(false)
      expect(needsPasswordRehash(stored)).toBe(false)
    }
  )

  it.each(VECTORS)(
    '旧格式 (m=8192, t=2, p=3): $name',
    async ({ password, legacy }) => {
      const stored = legacyHash(legacy)
      await expect(verifyPassword(password, stored)).resolves.toBe(true)
      await expect(verifyPassword(`${password}x`, stored)).resolves.toBe(false)
      expect(needsPasswordRehash(stored)).toBe(true)
    }
  )
})

describe('hashPassword', () => {
  it('产出现行格式, 每次换盐, 自己验得过', async () => {
    const [first, second] = await Promise.all([
      hashPassword('password1'),
      hashPassword('password1')
    ])

    expect(first).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[0-9a-f]{32}\$[0-9a-f]{64}$/
    )
    expect(second).not.toBe(first)
    expect(needsPasswordRehash(first)).toBe(false)
    await expect(verifyPassword('password1', first)).resolves.toBe(true)
    await expect(verifyPassword('password2', first)).resolves.toBe(false)
  })
})

describe('DUMMY_PASSWORD_HASH', () => {
  it('是解析得出的现行格式 (用户不存在时照样算一次), 任何密码都验不过', async () => {
    expect(needsPasswordRehash(DUMMY_PASSWORD_HASH)).toBe(false)
    await expect(verifyPassword('', DUMMY_PASSWORD_HASH)).resolves.toBe(false)
    await expect(
      verifyPassword('password1', DUMMY_PASSWORD_HASH)
    ).resolves.toBe(false)
  })
})

describe('认不出的哈希', () => {
  const hash = VECTORS[0].current
  it.each([
    ['空串', ''],
    ['bcrypt', '$2b$07$abcdefghijklmnopqrstuv'],
    ['别的 argon2 版本', `$argon2id$v=16$m=19456,t=2,p=1$${SALT}$${hash}`],
    ['内存超过上限', `$argon2id$v=19$m=65537,t=2,p=1$${SALT}$${hash}`],
    ['内存小于 8 × 并行度', `$argon2id$v=19$m=31,t=2,p=4$${SALT}$${hash}`],
    ['盐不是 hex', `$argon2id$v=19$m=19456,t=2,p=1$${'z'.repeat(32)}$${hash}`]
  ])('%s: 验不过, 不抛错', async (_name, stored) => {
    await expect(verifyPassword(VECTORS[0].password, stored)).resolves.toBe(
      false
    )
    expect(needsPasswordRehash(stored)).toBe(true)
  })
})
