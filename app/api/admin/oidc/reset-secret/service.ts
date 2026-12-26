import { randomBytes } from 'crypto'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { encryptClientSecret } from '~/lib/oidc/secret'
import type { KunActor } from '~/constants/role'
import type { AdminOidcCredential } from '~/types/api/oidc'

// 换一把新密钥, client_id 与其余配置不动: 依赖方只需改密钥这一项。旧密钥在提交的那一刻失效, 没有
// 新旧并存的过渡期 (adapter 每次都读库, 上游按元数据的摘要缓存客户端, 密钥变了就是另一条)。
// 明文只在这个响应里出现一次, 不进审计
export const resetOidcClientSecret = (
  id: number,
  actor: KunActor
): Promise<AdminOidcCredential | string> => {
  const clientSecret = randomBytes(32).toString('base64url')
  return kunTx(
    'admin.oidc.reset_secret',
    async ({ tx }) => {
      const client = kunExisting(
        await tx.orm.public.oidc_client
          .select('client_id', 'client_name')
          .where({ id })
          .updateFirst({ client_secret: encryptClientSecret(clientSecret) })
      )
      await recordAdminAudit(tx, actor, {
        action: 'oidc_client.reset_secret',
        summary: `管理员 ${actor.name} 重置了 OIDC 客户端「${client.client_name}」的密钥 (ID: ${id}, client_id: ${client.client_id})`
      })
      return { client_id: client.client_id, client_secret: clientSecret }
    },
    {
      violations: { rowMissing: 'OIDC 应用不存在或已被删除, 请刷新页面后重试' }
    }
  )
}
