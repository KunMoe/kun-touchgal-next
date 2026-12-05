import { describe, expect, it } from 'vitest'
import type * as z from 'zod'
import {
  classifyLoginIdentifier,
  isEmailShaped,
  loginIdentifierSchema,
  newEmailSchema
} from '~/validations/identifier'
import { loginSchema } from '~/validations/auth'
import {
  resetEmailSchema,
  sendResetEmailVerificationCodeSchema
} from '~/validations/user'
import {
  registerServerSchema,
  sendRegisterEmailVerificationCodeServerSchema
} from '~/validations/reserved-username.server'

const LOGIN_MESSAGE = '请输入合法的邮箱格式, 用户名则应为 1~17 位任意字符'

describe('isEmailShaped', () => {
  it('与注册、改邮箱的 zod 邮箱判定一致', () => {
    expect(isEmailShaped('kun@qq.com')).toBe(true)
    expect(isEmailShaped(' Kun.Chan@Example.COM ')).toBe(true)
    expect(isEmailShaped('kun_chan@qq.com')).toBe(true)
  })

  it('注册正则与改名放行的名字都不是邮箱形态', () => {
    // kunUsernameRegex 收 `@` 不收 `.`: 注册取不出邮箱形态的名字
    expect(isEmailShaped('kun@qq')).toBe(false)
    expect(isEmailShaped('Mr.Pizza')).toBe(false)
    expect(isEmailShaped('Nihil Contingens')).toBe(false)
    expect(isEmailShaped('kun')).toBe(false)
    expect(isEmailShaped('')).toBe(false)
  })
})

describe('newEmailSchema', () => {
  const TOO_LONG = '邮箱不能超过 254 个字符'
  const CAPTCHA = '0123456789abcdef0123456789abcdef'

  // 正好 length 个字符的邮箱; 域名在注册的白名单里
  const emailOfLength = (length: number) =>
    `${'a'.repeat(length - '@qq.com'.length)}@qq.com`

  const messagesOf = (schema: z.ZodType, value: unknown) =>
    schema.safeParse(value).error?.issues.map((issue) => issue.message)

  it('邮箱最长 254 个字符', () => {
    expect(emailOfLength(254)).toHaveLength(254)
    expect(messagesOf(newEmailSchema, emailOfLength(254))).toBeUndefined()
    expect(messagesOf(newEmailSchema, emailOfLength(255))).toEqual([TOO_LONG])
  })

  it('邮箱判定与 isEmailShaped 是同一个, 只是不 trim', () => {
    expect(messagesOf(newEmailSchema, 'Kun.Chan@Example.COM')).toBeUndefined()
    for (const value of ['kun@qq', 'Mr.Pizza', '', ' kun@qq.com ']) {
      expect(messagesOf(newEmailSchema, value)).toEqual([
        '请输入合法的邮箱格式'
      ])
    }
  })

  // 验证码与发码冷却的 Redis 键里是邮箱本身: 写这些键的两个发码入口, 以及拿邮箱去读它们的
  // 注册与改邮箱, 都不收超长的地址
  it.each<[string, z.ZodType, Record<string, string>]>([
    [
      '注册',
      registerServerSchema,
      { name: 'tester', code: '123456', password: 'pass1234' }
    ],
    [
      '注册的发码',
      sendRegisterEmailVerificationCodeServerSchema,
      { name: 'tester', captcha: CAPTCHA }
    ],
    ['改邮箱', resetEmailSchema, { code: '123456' }],
    ['改邮箱的发码', sendResetEmailVerificationCodeSchema, { captcha: CAPTCHA }]
  ])('%s的入口套的是它', (_, schema, rest) => {
    expect(
      messagesOf(schema, { ...rest, email: emailOfLength(254) })
    ).toBeUndefined()
    expect(messagesOf(schema, { ...rest, email: emailOfLength(255) })).toEqual([
      TOO_LONG
    ])
  })
})

describe('classifyLoginIdentifier', () => {
  it('邮箱形态判为 email, 其余判为 name', () => {
    expect(classifyLoginIdentifier('kun@qq.com')).toEqual({
      kind: 'email',
      raw: 'kun@qq.com'
    })
    expect(classifyLoginIdentifier('Mr.Pizza')).toEqual({
      kind: 'name',
      raw: 'Mr.Pizza'
    })
  })

  // 验证码的 Redis 键是裸邮箱: 规范化只能在数据库查询里做
  it('只 trim, 不改大小写', () => {
    expect(classifyLoginIdentifier('  Kun@QQ.com ')).toEqual({
      kind: 'email',
      raw: 'Kun@QQ.com'
    })
    expect(classifyLoginIdentifier(' KUN ')).toEqual({
      kind: 'name',
      raw: 'KUN'
    })
  })
})

describe('loginIdentifierSchema', () => {
  it('收邮箱与改名规则下的任意 1~17 个字符', () => {
    for (const value of [
      'kun@qq.com',
      'Mr.Pizza',
      'Nihil Contingens',
      'Turn.',
      '🦌先生',
      '❄️月代雪❄️',
      'k'.repeat(17),
      // 17 个平面外字符 (34 个 UTF-16 码元): 按码点计, 与 zod 的 .max、VarChar(17) 一致
      '𠮷'.repeat(17)
    ]) {
      expect(loginIdentifierSchema.safeParse(value)).toMatchObject({
        success: true,
        data: value
      })
    }
  })

  it('拒绝空串与超长的非邮箱串, 只报一条中文', () => {
    for (const value of [
      '',
      '   ',
      'k'.repeat(18),
      '𠮷'.repeat(18),
      // NUL: 库里存不了, 放过去查询会以 22021 报错
      'a\u0000b'
    ]) {
      const result = loginIdentifierSchema.safeParse(value)
      expect(result.success).toBe(false)
      expect(result.error?.issues.map((issue) => issue.message)).toEqual([
        LOGIN_MESSAGE
      ])
    }
  })

  it('非字符串也报同一条中文', () => {
    expect(
      loginIdentifierSchema.safeParse(42).error?.issues.map((i) => i.message)
    ).toEqual([LOGIN_MESSAGE])
  })

  it('超过 17 个字符的邮箱照收', () => {
    const email = `${'k'.repeat(30)}@example.com`
    expect(loginIdentifierSchema.safeParse(email).success).toBe(true)
  })

  it('loginSchema 的 name 由它派生, 先 trim', () => {
    const result = loginSchema.safeParse({
      name: '  Mr.Pizza ',
      password: 'pass1234',
      captcha: '0123456789abcdef0123456789abcdef'
    })
    expect(result.success).toBe(true)
    expect(result.data?.name).toBe('Mr.Pizza')
  })
})
