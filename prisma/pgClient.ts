import { createHash } from 'crypto'
import pg from 'pg'

// 名字必须由 SQL 文本确定性派生: pg 按 name 在每条连接上缓存已 Parse 的语句且从不
// DEALLOCATE, 同名异文会直接抛错, 因此名字既不能复用也不能随淘汰变化。
// sha1 十六进制 40 字符, 低于 PostgreSQL 语句名 63 字符上限。
export const statementNameOf = (sql: string) =>
  createHash('sha1').update(sql).digest('hex')

// 带参数数组、还没有名字的语句才补名字: BEGIN / COMMIT 是裸字符串, 驱动的探活语句不带 values,
// 游标与 prisma.prepare 的语句自己管名字
const named = (query: unknown) => {
  if (
    typeof query !== 'object' ||
    query === null ||
    !('text' in query) ||
    typeof query.text !== 'string' ||
    !('values' in query) ||
    !Array.isArray(query.values) ||
    ('name' in query && query.name) ||
    'submit' in query
  ) {
    return query
  }
  return { ...query, name: statementNameOf(query.text) }
}

interface Queryable {
  query(query: unknown, ...rest: unknown[]): unknown
}

// 给一个连接类加上语句命名。写成 mixin: 编译契约测试的假连接 (prisma/__tests__/support/sqlRecorder.ts)
// 与真连接经过的是同一段代码
export const withStatementNames = <
  Base extends new (...args: any[]) => Queryable
>(
  Client: Base
) =>
  class extends Client {
    override query(query: unknown, ...rest: unknown[]) {
      return super.query(named(query), ...rest)
    }
  }

// 应用连接池用的连接 (pg.Pool 的 Client 选项)。
//
// Prisma 8 只给 prisma.prepare 造出来的语句命名; ORM 与原生 SQL 的查询一律不带名字, 库端每次都
// 重新 Parse、重新做计划。作品页这类带好几层 include 的查询, 做计划比执行贵得多: 本机实测
// (2026-12-24, PG 17) 作品详情 0.97ms → 0.16ms, 资源列表 0.65ms → 0.11ms, 主键点查 0.09ms → 0.05ms。
// 这里按 SQL 文本补上名字, 同一条语句在一条连接上只 Parse 一次。
//
// 代价是每条连接上只增不减的预备语句, 由连接池的 maxLifetimeSeconds 给一个时间上界; 以及线上改列的
// 类型会让已缓存的语句报 0A000 (见 db/migrations/0022_admin_log_actor_name.sql 的文件头)
export const KunPgClient = withStatementNames(
  pg.Client as unknown as new (...args: any[]) => Queryable
) as unknown as typeof pg.Client
