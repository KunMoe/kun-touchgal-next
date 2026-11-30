import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { updatePatchResource as updatePatchResourceByRole } from '~/app/api/patch/resource/update'
import { sanitizeResourceLinksForAuditLog } from '~/app/api/patch/resource/_helper'
import { patchResourceUpdateSchema } from '~/validations/patch'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import type { KunActor } from '~/constants/role'

export const updatePatchResource = async (
  input: z.infer<typeof patchResourceUpdateSchema>,
  actor: KunActor
) => {
  const { resourceId } = input
  const resource = await prisma.patch_resource.findUnique({
    where: { id: resourceId }
  })
  if (!resource) {
    return '未找到该资源'
  }

  // 以操作者本人编辑: 送审豁免只看会话里的角色 (超级管理员豁免), 入口伪造不了。
  // 后台可以编辑任何状态的资源, 包括隐藏的 (编辑后仍是隐藏)
  const updatedResource = await updatePatchResourceByRole(input, actor, 'admin')
  if (typeof updatedResource === 'string') {
    return updatedResource
  }

  const sanitizedUpdated = {
    ...updatedResource,
    links: sanitizeResourceLinksForAuditLog(updatedResource.links)
  }

  const failure = await kunTx(
    'admin.resource.update.log',
    async ({ tx: prisma }) => {
      await recordAdminAudit(prisma, actor, {
        action: 'resource.update',
        // 新旧 note 各有 10007 上限, 拼接后超长由审计入口截到列宽以内; 此日志写在
        // 资源更新已提交之后, 写入失败会用 500 掩盖已生效的更新
        summary: `管理员 ${actor.name} 更新了一个资源信息\n\n原资源信息:\n${JSON.stringify(resource)}\n\n新资源信息:\n${JSON.stringify(sanitizedUpdated)}`
      })
    }
  )

  return failure ?? updatedResource
}
