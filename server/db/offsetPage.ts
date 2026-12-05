import type { Prisma } from '~/prisma/generated/prisma/client'

// offset 分页 (skip / take) 的全序前提 (T71)。
//
// Prisma 只在没写 orderBy 而带了 take / skip 时才补 ORDER BY id ASC; 写了非唯一的排序键就原样发出
// ORDER BY <键> LIMIT $n OFFSET $m, 不补决胜列。PostgreSQL 对并列行在不同的 LIMIT / OFFSET 下
// (top-N 堆排序的界不同, 或干脆换了计划) 不保证先后一致: 并列组跨页边界时, 有的行在两页各出现
// 一次, 有的行哪一页都不出现。计数类的列大量并列; created 由应用侧按毫秒打点, 同一毫秒写入的行
// (批量操作、并发请求) 同样并列。
//
// 所以 skip 只从这里写出 (lint 的 kun/inv-page-01 执法), 而这里的 orderBy 是末位为本模型主键
// { id } 的元组: 没有决胜列的写法过不了类型, 普通的 X[] 变量也传不进来 (类型证明不了它的末位)。
// 类型只约束末位有主键, 不约束方向: 方向跟着支撑索引或既有裁定走, 没有索引带着 id 的默认 desc。
// 返回值只有 orderBy / skip / take 三个键, 在 findMany 的参数里展开; 展开之后不要再写 orderBy
// (后写的会盖掉这里给的那一个, 同一条 lint 报)。
//
// 不在这里的: findMany + count 的包装、列表与 count 的 where 同源、页码钳制 (越界页返回 [] 是
// 刻意的)。offset 固有的「两次请求之间有行插入或删除, 后面的页错位一条」也不归它管

export type KunIdTail = { id: Prisma.SortOrder }

// 可变元组: readonly 元组赋不进 Prisma 的 `O | O[]`
export type KunTotalOrderBy<O> = [...O[], KunIdTail]

export interface KunPageInput {
  page: number
  limit: number
}

export const kunOffsetSlice = <const O extends object>(
  offset: number,
  take: number,
  orderBy: KunTotalOrderBy<O>
) => ({ orderBy, skip: offset, take })

export const kunPageSlice = <const O extends object>(
  input: KunPageInput,
  orderBy: KunTotalOrderBy<O>
) => kunOffsetSlice((input.page - 1) * input.limit, input.limit, orderBy)
