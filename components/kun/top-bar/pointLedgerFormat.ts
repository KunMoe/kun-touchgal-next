// 收支明细 (PointLedger.tsx) 的纯展示规则, 单测在 __tests__/pointLedger.test.ts

export const POINT_LEDGER_PAGE_SIZE = 20

// 负数用真正的减号 (U+2212) 而不是连字符: 与「+」同宽, tabular-nums 下一列数值的符号对得齐
const MINUS_SIGN = '\u2212'

export type PointDeltaTone = 'gain' | 'loss' | 'zero'

// 余额可以为负 (取消点赞会收回已发的萌萌点)
export const formatPointNumber = (value: number) =>
  value < 0 ? `${MINUS_SIGN}${-value}` : String(value)

// 一行流水的增减: 正数带「+」, 负数带减号。流水不写 0 的行, 万一有就不带符号
export const formatPointDelta = (
  delta: number
): { text: string; tone: PointDeltaTone } => {
  if (delta > 0) {
    return { text: `+${delta}`, tone: 'gain' }
  }
  if (delta < 0) {
    return { text: formatPointNumber(delta), tone: 'loss' }
  }
  return { text: '0', tone: 'zero' }
}

// 总页数, 至少 1 页; 大于 1 才画分页
export const pointLedgerPageCount = (
  total: number,
  limit = POINT_LEDGER_PAGE_SIZE
) => Math.max(1, Math.ceil(total / limit))
