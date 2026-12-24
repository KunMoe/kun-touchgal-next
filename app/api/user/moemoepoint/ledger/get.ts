import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'
import { getPointLedgerSchema } from '~/validations/user'

// 收支明细: 访客自己的萌萌点流水 (point_ledger, 写者只有 server/points/account.ts)。
// where 只按会话里的 uid, 入参不收 uid, 列表与总数同一个 where: 只看得到自己的。
// 按 id 倒序 (created 只作展示, 先后以 id 为准), 走 (user_id, id) 索引。reason 原样回库里的
// 类别, 名字由客户端经 constants/points.ts 的 pointLedgerReasonLabel 取 (认不出的显示「其他」)
export const getPointLedger = async (
  uid: number,
  input: z.infer<typeof getPointLedgerSchema>
) => {
  const where = { user_id: uid }
  const [rows, total] = await Promise.all([
    prisma.orm.public.point_ledger
      .where(where)
      .select('id', 'delta', 'reason', 'created')
      .with(kunPageSlice(input, [{ id: 'desc' }]))
      .all(),
    kunCount(prisma.orm.public.point_ledger.where(where))
  ])

  return {
    entries: rows.map((row) => ({
      id: row.id,
      delta: row.delta,
      reason: row.reason,
      created: toKunIsoDate(row.created)
    })),
    total
  }
}
