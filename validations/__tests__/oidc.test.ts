import { describe, expect, it } from 'vitest'
import {
  oidcClientCreateSchema,
  oidcClientUpdateSchema
} from '~/validations/oidc'

const client = {
  client_name: 'app',
  redirect_uris: ['https://app.example/callback'],
  scopes: ['openid', 'profile', 'email', 'offline_access'],
  grant_types: ['authorization_code', 'refresh_token']
}

const messagesOf = (input: unknown) => {
  const parsed = oidcClientCreateSchema.safeParse(input)
  return parsed.success ? [] : parsed.error.issues.map(({ message }) => message)
}

describe('OIDC 客户端的回调地址', () => {
  it.each([
    'https://app.example/callback',
    'https://app.example:8443/callback?a=1',
    'http://localhost:8080/callback',
    'http://127.0.0.1:8080/callback',
    'http://[::1]:8080/callback'
  ])('放行 %s', (uri) => {
    expect(
      messagesOf({
        ...client,
        redirect_uris: [uri],
        post_logout_redirect_uris: [uri]
      })
    ).toEqual([])
  })

  it.each([
    'http://app.example/callback',
    'http://127.0.0.1.evil.example/callback',
    'http://localhost.evil.example/callback',
    'http://127.0.0.1@evil.example/callback',
    'com.example.app:/callback',
    'javascript:alert(1)',
    'localhost:8080/callback',
    'app.example/callback'
  ])('拒绝 %s', (uri) => {
    const message = `回调地址须为 https:// 开头的完整网址 (本机回环地址可以用 http): ${uri}`

    expect(messagesOf({ ...client, redirect_uris: [uri] })).toEqual([message])
    expect(messagesOf({ ...client, post_logout_redirect_uris: [uri] })).toEqual(
      [message]
    )
  })

  it.each(['https://app.example/callback#x', 'https://app.example/callback#'])(
    '拒绝带 # 的 %s',
    (uri) => {
      const message = `回调地址不能带 # 片段: ${uri}`

      expect(messagesOf({ ...client, redirect_uris: [uri] })).toEqual([message])
      expect(
        messagesOf({ ...client, post_logout_redirect_uris: [uri] })
      ).toEqual([message])
    }
  )

  it('首尾的空白不落库', () => {
    expect(
      oidcClientCreateSchema.parse({
        ...client,
        redirect_uris: [' https://app.example/callback ']
      }).redirect_uris
    ).toEqual(['https://app.example/callback'])
  })

  it('更新走同一套规则', () => {
    expect(
      oidcClientUpdateSchema.safeParse({
        ...client,
        id: 1,
        redirect_uris: ['http://app.example/callback']
      }).success
    ).toBe(false)
  })
})

describe('OIDC 客户端的 scope 与授权类型', () => {
  it.each([
    ['scopes', ['openid', 'address']],
    ['grant_types', ['authorization_code', 'client_credentials']],
    ['grant_types', ['implicit']]
  ])('拒绝不认识的取值: %s = %j', (key, value) => {
    expect(
      oidcClientCreateSchema.safeParse({ ...client, [key]: value }).success
    ).toBe(false)
  })
})
