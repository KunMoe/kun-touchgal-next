import { NextResponse } from 'next/server'
import type { KoaContextWithOIDC } from 'oidc-provider'
import { errors } from 'oidc-provider'
import { getOidcProvider } from '~/lib/oidc/provider'
import { findAccount } from '~/lib/oidc/account'
import { buildRequestBridge } from '~/lib/oidc/webToNode'
import {
  kunRoute,
  kunSessionUnavailableResponse
} from '~/app/api/utils/kunRoute'
import { OIDC_MOUNT_PATH } from '~/config/oidc'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface PromptMissing {
  missingOIDCScope?: string[]
  missingOIDCClaims?: string[]
  missingResourceScopes?: Record<string, string[]>
}

type InteractionDetails = Awaited<
  ReturnType<ReturnType<typeof getOidcProvider>['interactionDetails']>
>

// 依赖方要求重新认证 (prompt=login, 或 max_age 已超出) 时, 站点 cookie 本身不算数:
// 只有这次交互开始之后才在站点登录过 (认证时刻不早于交互创建时刻) 才放行
const needsFreshLogin = (details: InteractionDetails, authTime: number) => {
  if (authTime >= details.iat) {
    return false
  }
  const { reasons, details: promptDetails } = details.prompt
  if (reasons.includes('login_prompt')) {
    return true
  }
  const maxAge = Number(promptDetails.max_age)
  return (
    reasons.includes('max_age') &&
    Number.isFinite(maxAge) &&
    Math.floor(Date.now() / 1000) - authTime > maxAge
  )
}

// 回到本站页面的重定向一律写相对的 Location, 由浏览器按它当前所在的源解析。不拿 req.url 当基址:
// 自托管下它的主机是进程的监听地址 (localhost:3000), 不是用户访问的域名, 拼出来的绝对地址把人
// 带到他自己的机器上 (X07-09)。NextResponse.redirect 只收绝对地址, 所以直接构造应答
const redirectWithinSite = (path: string, status: 303 | 307) =>
  new NextResponse(null, { status, headers: { Location: path } })

// uid 是解码过的路由参数, 进 Location 之前要重新编码: 头的值只收 Latin-1 且不能带换行,
// 原样拼进去时 /oidc/interaction/%E4%BD%A0/confirm 这样的请求会在构造应答时抛错 (500)。
// provider 签发的 uid 只有 URL 安全字符, 编码前后相同
const interactionPathOf = (uid: string) =>
  `${OIDC_MOUNT_PATH}/interaction/${encodeURIComponent(uid)}`

// 完成 login 交互：确认本站登录态后把 accountId 与站点的认证时刻写入 provider session。
export const GET = kunRoute.get({
  auth: 'optional',
  params: ({ uid }) => ({ uid }),
  handler: async ({ req, params: { uid }, actor: payload }) => {
    const interactionPath = interactionPathOf(uid)
    const loginPath = `/login?from=${encodeURIComponent(interactionPath)}`
    if (!payload) {
      return redirectWithinSite(loginPath, 307)
    }

    const provider = getOidcProvider()
    const bridge = await buildRequestBridge(req, false, { skipBody: true })
    bridge.req.push(null)
    // 认证时刻是站点登录的时刻 (令牌的 auth_time; 之前签发的令牌没有它, 取 iat), 不是此刻:
    // 否则 id_token 的 auth_time 恒为确认时刻, max_age / prompt=login 的重新认证要求被一个旧 cookie 零交互满足
    const siteAuthTime = payload.auth_time ?? payload.iat
    const authTime = siteAuthTime ?? 0
    try {
      const details = await provider.interactionDetails(bridge.req, bridge.res)
      if (needsFreshLogin(details, authTime)) {
        // 去站点登录页重新输入凭据, 登录后回到交互页再走一次 confirm
        return redirectWithinSite(loginPath, 307)
      }
      // 站点会话判为有效 (鉴权缓存还没过期), provider 却已认不出这个账号 (刚封禁或删号):
      // 照样写进 login 结果的话, 授权端点载不到账号又要求登录, 浏览器在两边之间来回跳转不停
      if (!(await findAccount({} as KoaContextWithOIDC, String(payload.uid)))) {
        await provider.interactionFinished(bridge.req, bridge.res, {
          error: 'access_denied',
          error_description: '该账号当前无法授权'
        })
        return bridge.toResponse()
      }
      await provider.interactionFinished(bridge.req, bridge.res, {
        login: { accountId: String(payload.uid), ts: siteAuthTime }
      })
    } catch (error) {
      // interaction 已被消费或过期（如后台 fetch 跑完 303 链后的重放）：
      // 回 interaction 页渲染「会话已失效」提示，而非 500。
      if (error instanceof errors.SessionNotFound) {
        return redirectWithinSite(interactionPath, 303)
      }
      throw error
    }
    return bridge.toResponse()
  }
})

// 完成 consent 交互：构造 Grant 授予请求的 scope/claims，或按取消返回 access_denied。
export const POST = kunRoute.post({
  auth: 'optional',
  params: ({ uid }) => ({ uid }),
  handler: async ({ req, params: { uid }, actor: viewer }) => {
    const provider = getOidcProvider()
    const denied = new URL(req.url).searchParams.get('error')

    const bridge = await buildRequestBridge(req, false, { skipBody: true })
    bridge.req.push(null)
    let details: Awaited<ReturnType<typeof provider.interactionDetails>>
    try {
      details = await provider.interactionDetails(bridge.req, bridge.res)
    } catch (error) {
      // 重复提交（如回退后再次点击同意）时 interaction 已不存在，同样回落友好提示。
      if (error instanceof errors.SessionNotFound) {
        return redirectWithinSite(interactionPathOf(uid), 303)
      }
      throw error
    }

    if (denied) {
      await provider.interactionFinished(bridge.req, bridge.res, {
        error: 'access_denied',
        error_description: '用户取消了授权'
      })
      return bridge.toResponse()
    }

    const accountId = details.session?.accountId
    if (!accountId) {
      return NextResponse.json('授权会话缺少登录态', { status: 401 })
    }
    // 同意页停留期间站点可能已登出或换了账号: 建 Grant 之前再按站点会话 (kunRoute 在入口
    // 解析的那份) 复核一次, 不一致就结束这次授权, 不替 SSO 会话里的旧账号授权
    if (!viewer || String(viewer.uid) !== accountId) {
      // 没拿到站点会话的答复不是「登录态已变化」: 不结束这次授权, 回同意页并说明原因
      // (page.tsx 读 unavailable 参数)。交互还在, 会话服务恢复后再点一次即可, 不必回依赖方
      // 重新发起。这是原生表单的提交, 所以不把那句 503 交给浏览器当页面
      if (!viewer && (await kunSessionUnavailableResponse(req))) {
        return redirectWithinSite(
          `${interactionPathOf(uid)}?unavailable=1`,
          303
        )
      }
      await provider.interactionFinished(bridge.req, bridge.res, {
        error: 'login_required',
        error_description: '站点登录态已变化, 请重新登录'
      })
      return bridge.toResponse()
    }

    const missing = details.prompt.details as PromptMissing
    let grant = details.grantId
      ? await provider.Grant.find(details.grantId)
      : undefined
    if (!grant) {
      grant = new provider.Grant({
        accountId,
        clientId: String(details.params.client_id ?? '')
      })
    }
    if (missing.missingOIDCScope) {
      grant.addOIDCScope(missing.missingOIDCScope.join(' '))
    }
    if (missing.missingOIDCClaims) {
      grant.addOIDCClaims(missing.missingOIDCClaims)
    }
    if (missing.missingResourceScopes) {
      for (const [indicator, scopes] of Object.entries(
        missing.missingResourceScopes
      )) {
        grant.addResourceScope(indicator, scopes.join(' '))
      }
    }
    const grantId = await grant.save()

    await provider.interactionFinished(
      bridge.req,
      bridge.res,
      { consent: { grantId } },
      { mergeWithLastSubmission: true }
    )
    return bridge.toResponse()
  }
})
