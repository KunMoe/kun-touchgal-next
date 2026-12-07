import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// 软引用登记: 数据库只替声明了外键的依附物做级联, 没有外键的引用列要靠每条删除路径记得清理,
// 漏一条就留下孤儿 (审核任务与申诉的三轮缺陷都是这样来的)。所以整型的 *_id / *_by 列默认
// 必须出现在某个 @relation(fields: [...]) 里; 确实不能或不该用外键的, 登记在这里并写明理由。
// 两个方向都执法: 新增软引用要先登记 (清单只减不增, 新增一项要在提交里说明为什么不能用外键),
// 给登记过的列加了外键也要把它从清单里删掉。
// 读的是 schema 文本 (与 user-fk-index.test.ts 同一写法), 不连库
const SOFT_REFERENCES: Record<string, string> = {
  'user_conversation.last_message_id':
    '只在发私信时写入、没有读者; 私信被删后悬空无害',
  'mail_campaign.max_user_id':
    '群发的收件范围上界, 是 user.id 的取值界限, 不指向某一行',
  'mail_campaign.cursor_user_id':
    '群发沿主键推进的游标, 是 user.id 的取值界限, 不指向某一行',
  'moderation_task.content_id':
    '(content_type, content_id) 多态引用写不成外键; 唯一的消费方 server/moderation/contentRef.ts 自己解析, 删除方的清理只是尽力而为。互斥弧外键按 T43 的触发条件重评',
  'moderation_task.patch_id':
    '只给 worker 按补丁分组串行用 (serializationKey), 补丁删除后悬空无害',
  'moderation_appeal.content_id':
    '与 moderation_task.content_id 同型的多态引用; 申诉处理按锁到的行结算, 锁到空集即判内容已删除',
  'moderation_appeal.handled_by':
    '处理人的 uid, 只写不读; 外键化 (SetNull) 随审核表外键化一起按 T43 的触发条件重评',
  'patch.bangumi_id': 'Bangumi 的条目编号, 是外部站点的标识, 不是本库的行',
  'patch.steam_id': 'Steam 的 appid, 是外部站点的标识, 不是本库的行',
  'search_outbox.patch_id':
    '补丁删除之后仍要入队一条意图, 由消费者按库的现状删除索引文档',
  'creator_application.legacy_message_id':
    '搬迁来源 (user_message 里的旧申请行) 的 id, 只给搬迁的迁移去重; 来源行随后由 0027 删除, 外键会挡住它',
  'user_feedback.legacy_message_id':
    '搬迁来源 (user_message 里的旧反馈行) 的 id, 只给搬迁的迁移去重; 来源行随后由 0027 删除, 外键会挡住它'
}

const schemaDir = fileURLToPath(new URL('../schema/', import.meta.url))

const referenceColumns = readdirSync(schemaDir)
  .filter((file) => file.endsWith('.prisma'))
  .flatMap((file) => [
    ...readFileSync(`${schemaDir}${file}`, 'utf8').matchAll(
      /^model (\w+) \{([\s\S]*?)^\}/gm
    )
  ])
  .flatMap(([, model, body]) => {
    const related = new Set(
      [...body.matchAll(/@relation\([^)]*fields: \[([^\]]*)\]/g)].flatMap(
        ([, fields]) => fields.split(',').map((field) => field.trim())
      )
    )
    return [...body.matchAll(/^\s*(\w+)\s+Int\??(?:\s|$)/gm)]
      .map(([, column]) => column)
      .filter((column) => /(_id|_by)$/.test(column))
      .map((column) => ({
        name: `${model}.${column}`,
        hasForeignKey: related.has(column)
      }))
  })

describe('软引用登记', () => {
  it('解析到 schema 里的整型引用列', () => {
    expect(referenceColumns.length).toBeGreaterThanOrEqual(58)
  })

  it('没有外键的整型引用列与登记表双向相等', () => {
    expect(
      referenceColumns
        .filter((column) => !column.hasForeignKey)
        .map((column) => column.name)
        .sort()
    ).toEqual(Object.keys(SOFT_REFERENCES).sort())
  })

  it.each(Object.entries(SOFT_REFERENCES))('%s 写了理由', (_, reason) => {
    expect(reason.trim().length).toBeGreaterThan(10)
  })
})
