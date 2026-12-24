import { ParamRef } from '@prisma/orm-postgres/relational-core/ast'
import postgres, { param } from '@prisma/orm-postgres/runtime'
import { contractFromJson } from '@prisma/orm-postgres/static'
import contractJson from '~/prisma/generated/contract.json' with { type: 'json' }
import type {
  CollectionRowOf,
  CollectionState,
  Condition,
  CreateInput,
  DefaultModelRow,
  HasRow,
  IncludeScalar,
  ModelAccessor,
  ScalarUpdateInput
} from '@prisma/orm-postgres/orm-client'
import type { JsonValue } from '@prisma/orm-postgres/contract/types'
import type { Contract } from '~/prisma/generated/contract.d'

// 查询的构造面: 不带连接, 造得出语句、发不出去。共享的投影、条件与原生 SQL 片段写在这上面, 不必
// 导入 ~/prisma/index (那边会建连接池), 纯模块与 mock 了 ~/prisma/index 的测试都能直接用。
// 执行一律经 ~/prisma/index 的 prisma 或 kunTx 给的 tx

export const kunContract = contractFromJson<Contract>(contractJson)

const { orm, raw, sql } = postgres({ contract: kunContract })

// 投影片段: kunModels.game.fragment((games) => games.select('id', 'name'))。经 .with(片段) 用在
// 查询与写入上, 也可以直接当 include 的回调; 取回的行的类型是 KunRowOf<typeof 片段>。
// 更新与删除把 .with(片段) 写在 .where(...) 前面 (片段的结果类型不带「已经写过 where」)
export const kunModels = orm.public

// 必有的多对一关系。include 的回调把关联行收窄之后, Prisma 的类型一律给这个关系加上 | null (回调里
// 可能写了过滤条件)。外键非空的关系一定查得到行, 在回调里套上它, 结果类型就不再可空:
//   .include('user', (user) => kunRequired(user.select('id', 'name')))
// 外键可空的关系与反向的一对一可能没有对应的行, 不能套 (lint 的 kun-typed/required-relation 按 contract 核对)
export const kunRequired = <C extends HasRow>(related: C) => {
  const { filters } = (related as unknown as { state: CollectionState }).state
  if (filters.length > 0) {
    throw new Error(
      'kunRequired: 带了过滤条件的关联行可能查不到, 类型要留着 null'
    )
  }
  return related as C & Pick<IncludeScalar<unknown>, 'kind'>
}

// 表与列: SQL 构造器的入口, 列 (kunTables.game.columns.id) 也用来声明原生 SQL 的结果
export const kunTables = sql.public

// 原生 SQL 模板。取行的以 .returnsRow({ 列 }).build() 结尾、交给 query; 不取行的以
// .affectedCount().build() 结尾、交给 execute; 当片段嵌进别的模板或条件里的以 .returns(类型) 结尾。
// 插进来的值一律是绑定参数, 只收数字 / 字符串 / 布尔 / bigint, 时间与数组用下面的几个函数包
export const kunSql = raw.sql

// 整个数组绑成一个参数: id = ANY(${kunIntArray(ids)})、unnest(${kunTextArray(keys)})
export const kunIntArray = (values: readonly number[]) =>
  ParamRef.of(values, { codec: { codecId: 'pg/int4@1', many: true } })
export const kunTextArray = (values: readonly string[]) =>
  ParamRef.of(values, { codec: { codecId: 'pg/text@1', many: true } })

// 模板里直接插数字就行; 值可能是 null 时才用这两个
export const kunInt = (value: number | null) =>
  param(value, { codecId: 'pg/int4@1' })
export const kunBigint = (value: number | null) =>
  param(value, { codecId: 'pg/int8number@1' })
// 全库的时间列是无时区的 timestamp, 存 UTC 墙钟
export const kunTimestamp = (value: Date) =>
  param(value, { codecId: 'pg/timestamp-date@1' })
export const kunJsonb = (value: unknown) =>
  param(value, { codecId: 'pg/jsonb@1' })

export type KunModel = keyof typeof kunModels & string
// jsonb 列的值
export type KunJson = JsonValue
// 查询结果里 varchar(n) 列的类型是带长度标记的 string, 手写的行 (拼出来的、测试夹具) 赋不进去。
// 函数的参数只关心它是字符串, 所以下面两个行类型都去掉标记; 查出来的行照样赋得进来
type PlainRow<T> = KunJson extends T
  ? T
  : T extends string
    ? string
    : T extends Date | Uint8Array
      ? T
      : T extends unknown[]
        ? PlainRow<T[number]>[]
        : T extends readonly unknown[]
          ? readonly PlainRow<T[number]>[]
          : T extends object
            ? { [Key in keyof T]: PlainRow<T[Key]> }
            : T
// 整行的标量列 (不含关系)
export type KunRow<M extends KunModel> = PlainRow<
  DefaultModelRow<Contract, M, 'public'>
>
// 投影片段取回的行
export type KunRowOf<Fragment extends (rows: never) => HasRow> = PlainRow<
  CollectionRowOf<ReturnType<Fragment>>
>
// 模型的集合: 共享函数的参数
export type KunCollection<M extends KunModel> = (typeof kunModels)[M]
// where 回调收到的字段访问器与它要返回的条件。共享条件写成 (game: KunFields<'game'>) => KunCondition,
// 既能直接交给 .where, 也能交给关系过滤的 some / none / every
export type KunFields<M extends KunModel> = ModelAccessor<Contract, M, 'public'>
export type KunCondition = Condition<Contract>
export type KunFilter<M extends KunModel> = (
  fields: KunFields<M>
) => KunCondition
export type KunCreate<M extends KunModel> = CreateInput<Contract, M, 'public'>
// 只有标量列, 不含关系上的嵌套写入: updateAndCount / updateAll 只收这些
export type KunUpdate<M extends KunModel> = ScalarUpdateInput<
  Contract,
  M,
  'public'
>
