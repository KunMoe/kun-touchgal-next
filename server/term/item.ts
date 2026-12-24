import { kunList } from '~/server/db/lists'
import type { KunRow } from '~/prisma/builder'

type TermItemRow = Pick<KunRow<'game_tag'>, 'id' | 'name' | 'count' | 'alias'>

// 标签与会社在列表、联想、详情页与关联编辑的响应里共有的几个字段
export const toTermItem = (term: TermItemRow) => ({
  id: term.id,
  name: term.name,
  count: term.count,
  alias: kunList(term.alias)
})
