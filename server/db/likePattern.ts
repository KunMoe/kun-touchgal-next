// LIKE / ILIKE 的模式。Prisma 的 .like / .ilike 把参数原样绑定, 不带 ESCAPE 子句: 参数里的 `_` / `%` 是
// 活通配符, 结尾的裸 `\` 还会让 PostgreSQL 抛 22025 (编译形状由 prisma/__tests__/compile-contract.test.ts
// 钉住)。所以交给它们的一律是这里造出来的模式, 原文里的这三个字符已经转义成字面量 (PostgreSQL 的默认
// 转义符是反斜杠); 直接交字符串由 lint 的 kun/inv-db-01 报错。

export type KunLikePattern = string & { readonly __kunLikePattern: true }

const patternOf = (before: string, value: string, after: string) =>
  `${before}${value.replace(/[\\%_]/g, '\\$&')}${after}` as KunLikePattern

// 整串匹配, 配 .ilike 就是大小写不敏感的相等。用在没有 lower() 索引的列上: 有 lower() 唯一索引的列
// (user.name / user.email) 走 server/identity/lookup.ts 的原生 `lower(列) = lower(输入)`
export const exactPattern = (value: string) => patternOf('', value, '')

export const prefixPattern = (value: string) => patternOf('', value, '%')

export const containsPattern = (value: string) => patternOf('%', value, '%')
