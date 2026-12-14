// Prisma 把 `{ equals, mode: 'insensitive' }` 编译成不带 ESCAPE 子句的 `ILIKE $1`,
// 参数里的 `_` / `%` 是活通配符, 结尾的裸 `\` 还会让 PostgreSQL 抛 22025
// (prisma/prisma#10810、#22072; 编译形状由 prisma/__tests__/compile-contract.test.ts 钉住)。
// 对没有 lower() 表达式索引的列做大小写不敏感的精确匹配一律经这里, 把 `\`, `%`, `_`
// 转义成字面量 (PostgreSQL LIKE / ILIKE 的默认转义符是反斜杠)。
// 有 lower() 唯一索引的列 (user.name / user.email) 走 server/identity/lookup.ts 的原生
// `lower(列) = lower(输入)`, 不用本函数。
export const insensitiveEquals = (value: string) => ({
  equals: value.replace(/[\\%_]/g, '\\$&'),
  mode: 'insensitive' as const
})
