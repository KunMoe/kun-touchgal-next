import { randomBytes } from 'crypto'
import * as z from 'zod'
import { kunModels } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunList } from '~/server/db/lists'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { encryptClientSecret } from '~/lib/oidc/secret'
import { toKunIsoDate } from '~/utils/isoDate'
import type { KunActor } from '~/constants/role'
import type {
  oidcClientCreateSchema,
  oidcClientUpdateSchema
} from '~/validations/oidc'
import type {
  AdminOidcClient,
  AdminOidcClientWithSecret
} from '~/types/api/oidc'
import type { KunRowOf } from '~/prisma/builder'

type AdminOidcAuditSource = Pick<
  AdminOidcClient,
  | 'client_id'
  | 'client_name'
  | 'redirect_uris'
  | 'post_logout_redirect_uris'
  | 'scopes'
  | 'grant_types'
  | 'token_endpoint_auth_method'
  | 'is_first_party'
  | 'disabled'
>

// 逐列点名: client_secret 是隐藏列 (prisma/columnPolicy.ts), 整行读取会被拒绝
const adminOidcClientSelect = kunModels.oidc_client.fragment((clients) =>
  clients.select(
    'id',
    'client_id',
    'client_name',
    'redirect_uris',
    'post_logout_redirect_uris',
    'grant_types',
    'response_types',
    'scopes',
    'token_endpoint_auth_method',
    'is_first_party',
    'disabled',
    'created',
    'updated'
  )
)

const toAdminOidcClient = (
  row: KunRowOf<typeof adminOidcClientSelect>
): AdminOidcClient => ({
  id: row.id,
  client_id: row.client_id,
  client_name: row.client_name,
  redirect_uris: kunList(row.redirect_uris),
  post_logout_redirect_uris: kunList(row.post_logout_redirect_uris),
  grant_types: kunList(row.grant_types),
  response_types: kunList(row.response_types),
  scopes: kunList(row.scopes),
  token_endpoint_auth_method: row.token_endpoint_auth_method,
  is_first_party: row.is_first_party,
  disabled: row.disabled,
  created: toKunIsoDate(row.created),
  updated: toKunIsoDate(row.updated)
})

// 进审计日志的字段是白名单: 逐个点名的非机密配置。client_secret (明文与密文) 不在其中,
// 以后给这张表加列也不会自动带进日志
const auditView = (client: AdminOidcAuditSource) => ({
  client_id: client.client_id,
  client_name: client.client_name,
  redirect_uris: client.redirect_uris,
  post_logout_redirect_uris: client.post_logout_redirect_uris,
  scopes: client.scopes,
  grant_types: client.grant_types,
  token_endpoint_auth_method: client.token_endpoint_auth_method,
  is_first_party: client.is_first_party,
  disabled: client.disabled
})

export const getOidcClients = async (): Promise<AdminOidcClient[]> => {
  const rows = await prisma.orm.public.oidc_client
    .with(adminOidcClientSelect)
    .orderBy((client) => client.created.desc())
    .all()
  return rows.map(toAdminOidcClient)
}

// 三个写入口都与审计日志同一个事务: first-party 客户端会跳过同意页、自动建 Grant, 谁在什么
// 时候建了它、把回调地址改成了什么必须查得到
export const createOidcClient = (
  input: z.infer<typeof oidcClientCreateSchema>,
  actor: KunActor
): Promise<AdminOidcClientWithSecret | string> => {
  // 明文 secret 仅在创建响应里一次性返回给管理员，落库存 AES-256-GCM 密文。
  const clientSecret = randomBytes(32).toString('base64url')
  return kunTx('admin.oidc.create', async ({ tx }) => {
    const client = toAdminOidcClient(
      await tx.orm.public.oidc_client.with(adminOidcClientSelect).create({
        client_id: `touchgal_${randomBytes(8).toString('hex')}`,
        client_secret: encryptClientSecret(clientSecret),
        client_name: input.client_name,
        redirect_uris: input.redirect_uris,
        post_logout_redirect_uris: input.post_logout_redirect_uris,
        scopes: input.scopes,
        grant_types: input.grant_types,
        response_types: ['code'],
        token_endpoint_auth_method: input.token_endpoint_auth_method,
        is_first_party: input.is_first_party
      })
    )
    await recordAdminAudit(tx, actor, {
      action: 'oidc_client.create',
      summary: `管理员 ${actor.name} 创建了 OIDC 客户端 (ID: ${client.id})\n\n${JSON.stringify(auditView(client))}`
    })
    return { ...client, client_secret: clientSecret }
  })
}

export const updateOidcClient = (
  input: z.infer<typeof oidcClientUpdateSchema>,
  actor: KunActor
) => {
  const { id, ...rest } = input
  return kunTx('admin.oidc.update', async ({ tx }) => {
    // 更新前的配置一并记下: 审计上线之前建的客户端没有创建日志可以回查。读在同一个事务里、
    // 没有加锁: 两位管理员同时改同一个客户端时, 后提交的那条里的「更新前」可能早于对方的提交。
    // 客户端不存在时下面的 kunExisting 抛错, 走不到写日志
    const before = await tx.orm.public.oidc_client
      .where({ id })
      .with(adminOidcClientSelect)
      .first()
    const client = toAdminOidcClient(
      kunExisting(
        await tx.orm.public.oidc_client
          .with(adminOidcClientSelect)
          .where({ id })
          .updateFirst({
            client_name: rest.client_name,
            redirect_uris: rest.redirect_uris,
            post_logout_redirect_uris: rest.post_logout_redirect_uris,
            scopes: rest.scopes,
            grant_types: rest.grant_types,
            token_endpoint_auth_method: rest.token_endpoint_auth_method,
            is_first_party: rest.is_first_party,
            disabled: rest.disabled
          })
      )
    )
    await recordAdminAudit(tx, actor, {
      action: 'oidc_client.update',
      summary: `管理员 ${actor.name} 更新了 OIDC 客户端 (ID: ${client.id})\n\n更新前:\n${JSON.stringify(before && auditView(toAdminOidcClient(before)))}\n\n更新后:\n${JSON.stringify(auditView(client))}`
    })
    return client
  })
}

export const deleteOidcClient = async (id: number, actor: KunActor) => {
  const failure = await kunTx('admin.oidc.delete', async ({ tx }) => {
    const client = toAdminOidcClient(
      kunExisting(
        await tx.orm.public.oidc_client
          .with(adminOidcClientSelect)
          .where({ id })
          .deleteFirst()
      )
    )
    await recordAdminAudit(tx, actor, {
      action: 'oidc_client.delete',
      summary: `管理员 ${actor.name} 删除了 OIDC 客户端 (ID: ${client.id})\n\n${JSON.stringify(auditView(client))}`
    })
  })
  return failure ?? {}
}
