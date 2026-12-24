import { kunModels } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunList } from '~/server/db/lists'
import type { KunRow } from '~/prisma/builder'
import type { KunTx } from '~/prisma/index'
import type { AppealContentType } from '~/constants/appeal'
import type { AppealLink } from '~/types/api/appeal'

type ModerationClient = KunTx

// 申诉页与管理端展示资源链接时读取的列, 与 AppealLink 的键一一对应: 多写一列这里编译不过, 少写一列
// 则取出的行赋不进 AppealLink。按链接在资源里的顺序
const APPEAL_LINK_COLUMNS = [
  'id',
  'storage',
  'content',
  'size',
  'code',
  'password'
] as const satisfies readonly (keyof AppealLink)[]

export const APPEAL_LINK_SELECT = kunModels.game_resource_link.fragment(
  (links) =>
    links
      .select(...APPEAL_LINK_COLUMNS)
      .orderBy((link) => link.sort_order.asc())
)

// 模型型号只属于 AI 翻译补丁 (其余类型落库恒为空串), 所以只在这类资源的申诉里出现;
// 不适用时返回 undefined, 申诉内容里不带这一项
export const getAppealModelName = (
  resource: Pick<KunRow<'game_resource'>, 'type' | 'model_name'>
) => (kunList(resource.type).includes('ai') ? resource.model_name : undefined)

// 删除内容时清理尚未处理的申诉, 已 approved/rejected 的申诉保留作历史记录
export const deletePendingAppeals = async (
  contentType: AppealContentType,
  contentId: number | number[],
  db: ModerationClient = prisma
) =>
  db.orm.public.moderation_appeal
    .where({ content_type: contentType, status: 'pending' })
    .where((appeal) =>
      Array.isArray(contentId)
        ? appeal.content_id.in(contentId)
        : appeal.content_id.eq(contentId)
    )
    .deleteAndCount()
