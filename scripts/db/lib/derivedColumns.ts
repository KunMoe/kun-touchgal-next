import { COMMENT_STATUS, RESOURCE_STATUS } from '~/constants/contentStatus'
// 7 个派生列的只读对账: 每条查询返回「列值与实算值不一致」的行数, 期望全为 0。
// 这些列没有任何应用层写入方, 只由 db/migrations 里的触发器维护。
// 只读: 发现不一致时不要拿这些表达式直接 UPDATE —— READ COMMITTED 下无锁的绝对重算
// 会把触发器刚加上的 +1 覆盖回去; 修正只能写成新的迁移, 在 SHARE 锁下回填
export const KUN_DERIVED_COLUMN_CHECKS: { column: string; sql: string }[] = [
  {
    column: 'game.favorite_count',
    sql: `
SELECT COUNT(*)::int AS mismatched
FROM "game" g
LEFT JOIN (
  SELECT game_id, COUNT(*)::int AS c
  FROM "user_game_favorite_folder_relation"
  GROUP BY game_id
) f ON f.game_id = g.id
WHERE g.favorite_count IS DISTINCT FROM COALESCE(f.c, 0)`
  },
  {
    column: 'game.resource_count',
    sql: `
SELECT COUNT(*)::int AS mismatched
FROM "game" g
LEFT JOIN (
  SELECT game_id, COUNT(*)::int AS c
  FROM "game_resource"
  WHERE status = ${RESOURCE_STATUS.public}
  GROUP BY game_id
) r ON r.game_id = g.id
WHERE g.resource_count IS DISTINCT FROM COALESCE(r.c, 0)`
  },
  {
    column: 'game.comment_count',
    sql: `
SELECT COUNT(*)::int AS mismatched
FROM "game" g
LEFT JOIN (
  SELECT game_id, COUNT(*)::int AS c
  FROM "game_comment"
  WHERE status = ${COMMENT_STATUS.public} AND resource_id IS NULL
  GROUP BY game_id
) c ON c.game_id = g.id
WHERE g.comment_count IS DISTINCT FROM COALESCE(c.c, 0)`
  },
  {
    column: 'game_tag.count',
    sql: `
SELECT COUNT(*)::int AS mismatched
FROM "game_tag" t
LEFT JOIN (
  SELECT tag_id, COUNT(*)::int AS c
  FROM "game_tag_relation"
  GROUP BY tag_id
) r ON r.tag_id = t.id
WHERE t.count IS DISTINCT FROM COALESCE(r.c, 0)`
  },
  {
    column: 'game_company.count',
    sql: `
SELECT COUNT(*)::int AS mismatched
FROM "game_company" c
LEFT JOIN (
  SELECT company_id, COUNT(*)::int AS c
  FROM "game_company_relation"
  GROUP BY company_id
) r ON r.company_id = c.id
WHERE c.count IS DISTINCT FROM COALESCE(r.c, 0)`
  },
  {
    // 解析表达式与 db/migrations 里 game_released_sort_trg 的函数体逐字一致,
    // 由 __tests__/migrationFiles.test.ts 守护; 触发器换代时两处一起改
    column: 'game.released_sort',
    sql: `
SELECT COUNT(*)::int AS mismatched
FROM "game"
WHERE released_sort IS DISTINCT FROM (
  CASE WHEN released ~ '^[0-9]{4}(-[0-9]{1,2}(-[0-9]{1,2})?)?$' THEN
      split_part(released, '-', 1)::int * 10000
      + COALESCE(NULLIF(split_part(released, '-', 2), '')::int, 0) * 100
      + COALESCE(NULLIF(split_part(released, '-', 3), '')::int, 0)
  END
)`
  },
  {
    // 与 game_rating_stat_weighted_trg 的函数体逐字一致, 守护与换代同上
    column: 'game_rating_stat.weighted',
    sql: `
SELECT COUNT(*)::int AS mismatched
FROM "game_rating_stat"
WHERE weighted IS DISTINCT FROM
    CASE WHEN count > 0
      THEN (count * avg_overall + 10 * 6.87) / (count + 10)
      ELSE 0
    END`
  }
]
