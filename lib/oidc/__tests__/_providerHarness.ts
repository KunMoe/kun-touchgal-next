import { generateKeyPairSync } from 'node:crypto'
import { createServer } from 'node:http'
import { expect } from 'vitest'
import Provider from 'oidc-provider'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import type { interactionPolicy, JWK } from 'oidc-provider'
import { loadKunExistingGrant } from '../existingGrant'
import {
  renderOidcError,
  renderOidcLogoutConfirm,
  renderOidcLogoutDone
} from '../pages'

// 用真实的 oidc-provider (内存 adapter) 跑授权与登出端点。站点会话由各测试文件 mock:
// 站点 cookie 里的 token 写成 'site-<uid>'

export const TOKEN_COOKIE = 'kun-touchgal-token'
// CLIENT_ID 是一方应用 (is_first_party, 免同意), THIRD_PARTY_CLIENT_ID 要用户点同意
export const CLIENT_ID = 'rp'
export const THIRD_PARTY_CLIENT_ID = 'rp-third'
export const REDIRECT_URI = 'https://rp.example/cb'
// 后台可以填任何字符, 页面上要转义
export const CLIENT_NAME = '论坛 <b>&"'

const signingKey = generateKeyPairSync('rsa', {
  modulusLength: 2048
}).privateKey.export({ format: 'jwk' }) as JWK

// 站点 cookie 'site-<uid>' 对应的会话 (resolveKunSiteSession 的返回形状), 不在 live 里就是失效
export const siteSessionResolver =
  (live: Set<number>) => async (token: string) => {
    const uid = Number(token.replace('site-', ''))
    return live.has(uid)
      ? {
          kind: 'authenticated',
          payload: {
            iss: '',
            aud: '',
            jti: `jti-${uid}`,
            uid,
            name: 'u',
            role: 1
          },
          user: { id: uid, name: 'u', role: 1, status: 0, blocked_tag_ids: [] }
        }
      : { kind: 'anonymous' }
  }

// accounts: findAccount 认的账号, 删掉即模拟封禁或删号
export const buildProvider = (
  policy: interactionPolicy.DefaultPolicy,
  accounts: Set<string>,
  setup: (provider: Provider) => void = () => {}
) => {
  const provider = new Provider('http://127.0.0.1/', {
    clients: [
      {
        client_id: CLIENT_ID,
        client_name: CLIENT_NAME,
        client_secret: 'secret',
        redirect_uris: [REDIRECT_URI],
        grant_types: ['authorization_code'],
        response_types: ['code'],
        is_first_party: true
      },
      {
        client_id: THIRD_PARTY_CLIENT_ID,
        client_secret: 'secret',
        redirect_uris: [REDIRECT_URI],
        grant_types: ['authorization_code'],
        response_types: ['code'],
        is_first_party: false
      }
    ],
    extraClientMetadata: { properties: ['is_first_party'] },
    jwks: { keys: [signingKey] },
    cookies: { keys: ['test-cookie-key'] },
    pkce: { required: () => false },
    features: {
      devInteractions: { enabled: false },
      rpInitiatedLogout: {
        enabled: true,
        logoutSource: renderOidcLogoutConfirm,
        postLogoutSuccessSource: renderOidcLogoutDone
      }
    },
    renderError: renderOidcError,
    interactions: {
      policy,
      url: (_ctx, interaction) => `/interaction/${interaction.uid}`
    },
    findAccount: (_ctx, id) =>
      accounts.has(id)
        ? { accountId: id, claims: () => ({ sub: id }) }
        : undefined,
    loadExistingGrant: loadKunExistingGrant
  })
  setup(provider)

  // 模拟站点的交互页与 confirm: GET 回交互详情, /login?as=<uid> 以该账号完成 login 交互,
  // /consent 照 confirm 的 POST 授予缺的 scope 完成 consent 交互
  provider.use(async (ctx, next) => {
    const match = /^\/interaction\/([^/]+)(\/login|\/consent)?$/.exec(ctx.path)
    if (!match) {
      return next()
    }
    if (match[2] === '/login') {
      ctx.respond = false
      await provider.interactionFinished(ctx.req, ctx.res, {
        login: { accountId: String(ctx.query.as) }
      })
      return
    }
    if (match[2] === '/consent') {
      const details = await provider.interactionDetails(ctx.req, ctx.res)
      const grant = new provider.Grant({
        accountId: details.session?.accountId,
        clientId: String(details.params.client_id)
      })
      grant.addOIDCScope(String(details.params.scope))
      const grantId = await grant.save()
      ctx.respond = false
      await provider.interactionFinished(
        ctx.req,
        ctx.res,
        { consent: { grantId } },
        { mergeWithLastSubmission: true }
      )
      return
    }
    const details = await provider.interactionDetails(ctx.req, ctx.res)
    ctx.body = { prompt: details.prompt }
  })
  return provider
}

export const startServer = async (provider: Provider) => {
  const server: Server = createServer(provider.callback())
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { server, base: `http://127.0.0.1:${port}` }
}

export interface Browser {
  base: string
  jar: Map<string, string>
}

const cookieHeader = (browser: Browser, site?: number) =>
  [
    ...[...browser.jar.entries()].map(([k, v]) => `${k}=${v}`),
    ...(site === undefined ? [] : [`${TOKEN_COOKIE}=site-${site}`])
  ].join('; ')

export const send = async (
  browser: Browser,
  url: string,
  site: number | undefined,
  init: { method?: string; body?: string } = {}
) => {
  const res = await fetch(new URL(url, browser.base), {
    method: init.method ?? 'GET',
    body: init.body,
    headers: {
      accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
      cookie: cookieHeader(browser, site),
      ...(init.body
        ? { 'content-type': 'application/x-www-form-urlencoded' }
        : {})
    },
    redirect: 'manual'
  })
  for (const raw of res.headers.getSetCookie()) {
    const [pair] = raw.split(';')
    const index = pair.indexOf('=')
    const name = pair.slice(0, index).trim()
    const value = pair.slice(index + 1).trim()
    if (!value || /expires=Thu, 01 Jan 1970/i.test(raw)) {
      browser.jar.delete(name)
    } else {
      browser.jar.set(name, value)
    }
  }
  return res
}

// interaction 是 login 交互, consent 是同意屏
export type Outcome =
  | { kind: 'code'; sub: string }
  | { kind: 'error'; error: string }
  | { kind: 'interaction'; uid: string; reasons: string[] }
  | { kind: 'consent'; uid: string; reasons: string[] }
  | { kind: 'status'; status: number }

// 读出授权码属于哪个账号 (内存 adapter 里存着它的 accountId)
const subOfCode = async (provider: Provider, code: string) => {
  const stored = await provider.AuthorizationCode.find(code)
  return stored?.accountId ?? '<none>'
}

// 跟着 303 走, 遇到上游的自动提交表单 (换号时的 end_session_confirm) 就照着提交,
// 直到落到依赖方的 redirect_uri、交互页或一个非跳转的响应。
// onResponse 能看到途中每个响应 (比如检查谁写了 Set-Cookie)
export const follow = async (
  browser: Browser,
  start: string,
  site: number | undefined,
  provider: Provider,
  onResponse: (res: Response, url: string) => void = () => {}
): Promise<Outcome> => {
  let url = start
  let init: { method?: string; body?: string } = {}
  for (let i = 0; i < 12; i++) {
    const res = await send(browser, url, site, init)
    onResponse(res, url)
    init = {}
    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location) {
      const next = new URL(location, new URL(url, browser.base))
      if (next.href.startsWith(REDIRECT_URI)) {
        const error = next.searchParams.get('error')
        if (error) {
          return { kind: 'error', error }
        }
        return {
          kind: 'code',
          sub: await subOfCode(provider, next.searchParams.get('code') ?? '')
        }
      }
      url = next.pathname + next.search
      continue
    }
    if (res.status === 200 && url.startsWith('/interaction/')) {
      const { prompt } = (await res.json()) as {
        prompt: { name: string; reasons: string[] }
      }
      if (prompt.name !== 'consent') {
        expect(prompt.name).toBe('login')
      }
      return {
        kind: prompt.name === 'consent' ? 'consent' : 'interaction',
        uid: url.split('/')[2],
        reasons: prompt.reasons
      }
    }
    const text = await res.text()
    const form = /<form[^>]*action="([^"]+)"[^>]*>([\s\S]*?)<\/form>/.exec(text)
    if (res.status === 200 && form) {
      const fields = [...form[2].matchAll(/name="([^"]+)" value="([^"]*)"/g)]
      url = new URL(form[1]).pathname
      init = {
        method: 'POST',
        body: new URLSearchParams(fields.map(([, k, v]) => [k, v])).toString()
      }
      continue
    }
    return { kind: 'status', status: res.status }
  }
  throw new Error('跳转次数过多')
}

export const authorizeUrl = (extra = '', clientId = CLIENT_ID) =>
  `/auth?client_id=${clientId}&response_type=code&scope=openid` +
  `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}${extra}`

// 以账号 uid 走完一次授权 (第一次需要 login 交互), 在浏览器里留下 provider 会话
export const loginOnce = async (
  browser: Browser,
  provider: Provider,
  uid: number
) => {
  const first = await follow(browser, authorizeUrl(), uid, provider)
  expect(first.kind).toBe('interaction')
  if (first.kind !== 'interaction') {
    return
  }
  const done = await follow(
    browser,
    `/interaction/${first.uid}/login?as=${uid}`,
    uid,
    provider
  )
  expect(done).toEqual({ kind: 'code', sub: String(uid) })
}

// 照登出确认页上真实的表单与按钮提交: 表单里的隐藏字段, 加上被点的按钮自己的 name / value。
// 按钮在表单外面, 只有 form 属性指着那张表单的才提交得了它
export const submitLogoutPage = async (
  browser: Browser,
  page: Response,
  site: number | undefined,
  answer: 'yes' | 'no'
) => {
  const html = await page.text()
  const form =
    /<form id="([^"]+)" method="post" action="([^"]+)">([\s\S]*?)<\/form>/.exec(
      html
    )
  if (!form) {
    throw new Error('登出确认页上没有表单')
  }
  const attr = (tag: string, name: string) =>
    new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1]
  const buttons = [...html.matchAll(/<button[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => attr(tag, 'form') === form[1])
  const button = buttons.find(
    (tag) => (attr(tag, 'name') === 'logout') === (answer === 'yes')
  )
  if (!button) {
    throw new Error(`登出确认页上没有「${answer}」对应的按钮`)
  }
  const body = new URLSearchParams(
    [...form[3].matchAll(/<input[^>]*>/g)].map(([tag]) => [
      attr(tag, 'name') ?? '',
      attr(tag, 'value') ?? ''
    ])
  )
  const name = attr(button, 'name')
  if (name) {
    body.set(name, attr(button, 'value') ?? '')
  }
  return send(browser, new URL(form[2]).pathname, site, {
    method: 'POST',
    body: body.toString()
  })
}

// 依赖方发起的登出: 打开登出确认页, 点退出 (yes) 或保持登录 (no), 返回确认请求的响应
export const rpLogout = async (
  browser: Browser,
  site: number | undefined,
  answer: 'yes' | 'no'
) =>
  submitLogoutPage(
    browser,
    await send(browser, `/session/end?client_id=${CLIENT_ID}`, site),
    site,
    answer
  )
