import { globSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// pnpm 把脚本名之后的 -- 原样传给 vitest, 它后面的路径不再起过滤作用: 想跑一个文件, 实际跑了全量。
// 规则文件里的命令会被照抄着执行, 所以拦住这种写法再写回去

const DOCS = ['AGENTS.md', 'CLAUDE.md', ...globSync('.claude/rules/**/*.md')]
const UNFILTERED_TEST_COMMAND = /\bpnpm (?:run )?test\s+--(?=\s|$)/

describe('规则文件里跑单个测试的命令', () => {
  it.each(DOCS)('%s 不在测试路径前写 --', (file) => {
    const lines = readFileSync(path.join(process.cwd(), file), 'utf8').split(
      '\n'
    )
    const offenders = lines.flatMap((line, index) =>
      UNFILTERED_TEST_COMMAND.test(line) ? [`${file}:${index + 1}`] : []
    )

    expect(offenders, '去掉路径前的 --, 写成 pnpm test <路径>').toEqual([])
  })
})
