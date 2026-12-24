import 'dotenv/config'
import { parseArgs } from 'util'
import {
  kunConnect,
  kunExportObjects,
  kunPlanPrismaChanges,
  kunRunCli
} from './lib/runtime'

// 把本地原型库直接改成 prisma/schema 的样子, 不留迁移文件。只用于本地: 定下来的改动仍要用
// pnpm db:new 落成迁移。
//   pnpm prisma:push
//   pnpm prisma:push --accept-data-loss   改动会丢数据时要明说
// 不直接用 prisma db update: 部分索引、表达式索引与 CHECK 约束在 schema 里声明不了, 它会把
// 它们当成多余的删掉 (用户名与邮箱的大小写唯一就靠其中两个), 而且不为此询问

kunRunCli(async () => {
  const { values } = parseArgs({
    options: { 'accept-data-loss': { type: 'boolean', default: false } }
  })

  const client = await kunConnect(
    process.env.KUN_DATABASE_URL,
    'KUN_DATABASE_URL'
  )
  try {
    const { statements, dataLoss, notes } = kunPlanPrismaChanges(
      await kunExportObjects(client)
    )
    for (const note of notes) {
      console.log(`  ${note}`)
    }
    if (statements.length === 0) {
      console.log(
        notes.length > 0 ? '没有执行任何语句' : '✓ 库已经与 schema 一致'
      )
      return
    }
    for (const statement of statements) {
      console.log(`${statement};`)
    }
    if (dataLoss.length > 0 && !values['accept-data-loss']) {
      throw new Error(
        '以上改动会丢数据, 没有执行。确认可以丢再加 --accept-data-loss'
      )
    }

    await client.query('BEGIN')
    for (const statement of statements) {
      await client.query(statement)
    }
    await client.query('COMMIT')
    console.log(`✓ 执行了 ${statements.length} 条语句`)
  } finally {
    await client.end()
  }
})
