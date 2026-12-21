import type { Grant, KoaContextWithOIDC } from 'oidc-provider'

// 可信一方应用登录后免同意: 找不到可用的 grant 时直接为请求的 scope 建授权并返回,
// provider 便跳过 consent 交互; 第三方 client 仍走 ConsentCard。
// 「可用」看的是 Grant.find 的结果, 不是会话里有没有 grantId: Grant 的过期时刻在首次保存时就定了
// (14 天, 之后再存也沿用), provider 会话却每次授权都续满 14 天, 会话里那个 grantId 指向的 Grant
// 过期或被撤销之后也不会被清掉。只看 grantId 的话一方应用每 14 天要被同意屏拦一次。
// 新建的 grant 由上游 loadGrant 写回 session.grantIdFor, 陈旧的 id 随之被替换。
// 限制: offline_access 被 oidc-provider 强制要求经 consent prompt 才保留, 故本路径不覆盖
// 需要 refresh token 的场景——请求 offline_access 的一方应用仍会显示同意屏。
export const loadKunExistingGrant = async (
  ctx: KoaContextWithOIDC
): Promise<Grant | undefined> => {
  const { client, session } = ctx.oidc
  if (!client || !session) {
    return undefined
  }
  const grantId =
    ctx.oidc.result?.consent?.grantId ?? session.grantIdFor(client.clientId)
  if (grantId) {
    const grant = await ctx.oidc.provider.Grant.find(grantId)
    if (grant) {
      return grant
    }
  }
  const isFirstParty = (client as { is_first_party?: boolean }).is_first_party
  if (!isFirstParty || !session.accountId) {
    return undefined
  }
  const grant = new ctx.oidc.provider.Grant({
    clientId: client.clientId,
    accountId: session.accountId
  })
  const scope = ctx.oidc.params?.scope
  if (typeof scope === 'string' && scope) {
    grant.addOIDCScope(scope)
  }
  await grant.save()
  return grant
}
