import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// 给代理读的规则文件: AGENTS.md、CLAUDE.md 与 .claude/rules/。整份加载进会话的文字越长, 单条规则
// 越容易被漏掉, 所以限制长度; 带 paths 的规则只在碰到匹配的文件时加载, 路径对不上时它悄悄失效,
// 所以核对 paths。约定只写在规则里, AGENTS.md 留全局的几条与清单, CLAUDE.md 只导入 AGENTS.md

const ROOT = process.cwd()
const RULES_DIR = '.claude/rules'

// AGENTS.md 按字节算: Codex 只读它的前 32 KiB (project_doc_max_bytes 的默认值), 后面的看不到
const AGENTS_MAX_BYTES = 32 * 1024
const CLAUDE_MAX_CHARS = 1_000
const MAX_LINES = 200
const RULE_MAX_CHARS = 8_000

// 不带 paths、每个会话都加载的规则。只放漏读了就会出事、又没法用路径圈住的
const ALWAYS_LOADED = ['transactions-and-locks.md']

const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8')

const ruleFiles = readdirSync(path.join(ROOT, RULES_DIR), {
  recursive: true,
  encoding: 'utf8'
}).filter((file) => file.endsWith('.md'))

// 含还没提交的新文件
const repoFiles = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { cwd: ROOT, encoding: 'utf8' }
)
  .split('\0')
  .filter(Boolean)

// frontmatter 写坏时 Claude Code 当它没有 paths、每个会话都加载, 所以这里只认一种写法
const pathsOf = (file: string): string[] | null => {
  const frontmatter = /^---\npaths:\n((?: {2}- '[^'\n]+'\n)+)---\n/.exec(
    read(`${RULES_DIR}/${file}`)
  )
  return (
    frontmatter && [...frontmatter[1].matchAll(/'([^']+)'/g)].map(([, p]) => p)
  )
}

describe('规则文件的长度', () => {
  it('AGENTS.md 不超过 200 行、32 KiB', () => {
    const source = read('AGENTS.md')
    const hint = `把新增的约定写进 ${RULES_DIR}/ 下对应主题的规则, 不要调大上限`
    expect(source.split('\n').length, hint).toBeLessThanOrEqual(MAX_LINES)
    expect(Buffer.byteLength(source), hint).toBeLessThanOrEqual(
      AGENTS_MAX_BYTES
    )
  })

  // 导入写在反引号或代码块里不算数, 那样 Claude Code 就读不到 AGENTS.md
  it('CLAUDE.md 导入 AGENTS.md, 自己不超过 1000 字', () => {
    const source = read('CLAUDE.md')
    expect(source).toMatch(/^@AGENTS\.md$/m)
    expect(source.length, '约定不写在这里').toBeLessThanOrEqual(
      CLAUDE_MAX_CHARS
    )
  })

  it.each(ruleFiles)('%s 不超过 200 行、8000 字', (file) => {
    const source = read(`${RULES_DIR}/${file}`)
    expect(source.split('\n').length).toBeLessThanOrEqual(MAX_LINES)
    expect(source.length, '按主题拆成两份').toBeLessThanOrEqual(RULE_MAX_CHARS)
  })
})

describe('规则文件的加载', () => {
  it('只有登记过的规则不带 paths', () => {
    expect(ruleFiles.filter((file) => pathsOf(file) === null)).toEqual(
      ALWAYS_LOADED
    )
  })

  it('paths 的每一条都对得上现有的文件', () => {
    const dangling = ruleFiles.flatMap((file) =>
      (pathsOf(file) ?? [])
        .filter(
          (glob) =>
            !repoFiles.some((repoFile) => path.matchesGlob(repoFile, glob))
        )
        .map((glob) => `${file}: ${glob}`)
    )
    expect(dangling, '目录或文件改名之后, 规则的 paths 要一起改').toEqual([])
  })

  it('AGENTS.md 的清单与规则文件一一对应', () => {
    const listed = [
      ...read('AGENTS.md').matchAll(/\]\(\.claude\/rules\/([^)]+)\)/g)
    ].map(([, file]) => file)
    expect(listed.toSorted()).toEqual(ruleFiles.toSorted())
  })
})
