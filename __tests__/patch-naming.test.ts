import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// 游戏条目叫 game。patch 只剩补丁 (资源分区 'patch'、鲲补丁) 与部分更新两种意思, 外加几处改不得的
// 存量名字 (AGENTS.md 的命名一条)。这里扫描全部受管文件, 拦住把条目又叫回 patch 的新代码

const ROOT = process.cwd()

// 不扫: 只追加的历史、生成物、第三方内容与二进制
const SKIPPED =
  /^(db\/|patches\/|posts\/|public\/|pnpm-(lock|workspace)\.yaml$|README\.md$|\.git-blame-ignore-revs$|lib\/tagMap\.ts$|__tests__\/patch-naming\.test\.ts$)|\.(png|jpe?g|webp|avif|gif|ico|svg|woff2?|wasm)$/

const ALLOWED: [reason: string, pattern: RegExp][] = [
  ['dispatch 恰好含这几个字母', /dispatch\w*/gi],
  ['HTTP 方法', /\bPATCH\b/g],
  ['迁移文件名', /\b\d{4}_\w*patch\w*/g],
  // 表、列、索引、约束的物理名。Prisma 的模型与字段早已是 game, 在 TypeScript 里误用它们过不了类型检查
  ['库里的物理名', /\b(?:user_|upffr_)?patch_(?:[a-z0-9_]+\b|(?=\())/g],
  [
    '原生 SQL 里的 patch 表',
    /\b(?:FROM|JOIN|INTO|UPDATE|ON|ONLY|TABLE)\s+(?:"?public"?\\?\.)?"?patch\b/g
  ],
  ['Prisma 编译出的表名', /"public"(?:\\?\.)"patch"/g],
  // 'patch' 作为值是资源分区, 或类型里的历史值; 别的联合里误写它过不了类型检查
  ['资源分区的值', /(['"`])patch\1/g],
  ['深链与查询里的资源分区', /\b(?:resourceSection|section)[=:]\s*patch\b/g],
  ['数组字面量里的历史类型值', /\{(?:\w+,)?patch\}/g],
  [
    'S3 目录与公开地址',
    /(?<!api\/)\bpatch\\?\/(?=tmp|\d|\\d|\$\{|\{|<|\(|\*|\.\.\.|lock-order|['"`）)\s])/g
  ],
  ['给站外保留的旧接口地址', /\/api\/patch\/(?:introduction|moyu|\*)/g],
  [
    '鲲补丁 (moyu)',
    /\b\w*(?:MoyuPatch|MOYU_PATCH)\w*|\bmoyu:patch-resource|\/v2\/moyu\/patches|\bfetchKunPatchData\b/g
  ],
  ['补丁资源', /\b(?:isPatch|galgamePatchResourceCount)\b/g],
  [
    '部分更新',
    /\b(?:patchKunUser|adminPatchUserSchema|AdminUserPatchResult|UserStatePatch|patchUser|patchLocal)\b/g
  ],
  ['上游仓库与域名', /kun-galgame-patch(?:-next)?|touchgal-patch\.moyu\.moe/g],
  [
    '恰好带着这几个字母的词与示例',
    /\b(?:patched|xpatch|(?:add|drop)_patch_(?:foo|bar))\b/g
  ],
  [
    'pnpm 的依赖补丁',
    /\bpatches\/(?:@?[\w@./-]+\.patch)?|\bpatchedDependencies\b/g
  ]
]

// 单独的 patch 按意思分不出来, 逐个文件登记; 用不上的登记也会报
const BARE_PATCH: Record<string, string[]> = {
  部分更新的参数名: [
    'components/admin/moderation/Card.tsx',
    'components/admin/moderation/Container.tsx',
    'components/edit/form/merge.ts',
    'components/edit/types.ts',
    'components/settings/user/appeal/AppealDialog.tsx',
    'hooks/useKunListCore.ts',
    'server/render/sanitizeSchema.ts',
    'store/editStore.ts',
    'store/rewriteStore.ts',
    'utils/externalSource.ts',
    'utils/list/kunListMachine.ts'
  ],
  测试夹具的部分覆盖: [
    'app/api/resource/__tests__/service.test.ts',
    'app/api/shop/order/__tests__/service.test.ts',
    'components/admin/shop/__tests__/changes.test.ts',
    'components/edit/form/__tests__/merge.test.ts',
    'components/kun/toast/__tests__/announcement.test.ts',
    'components/shop/__tests__/shopView.test.ts',
    'server/search/__tests__/indexAdmin.test.ts',
    'store/__tests__/session.test.ts',
    'utils/__tests__/externalSource.test.ts',
    'utils/list/__tests__/kunListMachine.test.ts',
    'utils/shop/__tests__/offerAction.test.ts',
    'utils/shop/__tests__/offerFacts.test.ts'
  ],
  '资源分区的键, 或说的就是补丁资源': [
    'app/api/admin/appeal/__tests__/handle.test.ts',
    'app/api/game/moyu/service.ts',
    'app/api/game/resource/__tests__/get.test.ts',
    'app/api/game/resource/__tests__/section-cache-invalidation.test.ts',
    'components/game/resource/publish/PublishResource.tsx',
    'components/ui/__tests__/Radio.test.ts',
    'constants/__tests__/permission-matrix.test.ts',
    'constants/__tests__/resource.test.ts',
    'constants/resource.ts',
    'scripts/taxonomy/__tests__/verify.db.test.ts',
    'scripts/taxonomy/__tests__/verify.test.ts',
    'server/admin/resource/__tests__/delete.test.ts',
    'server/content/resource/__tests__/remove.test.ts',
    'tools/ui-gallery/app/_families/radio.tsx',
    'tools/ui-gallery/app/_families/tabs.tsx',
    'validations/__tests__/resourceTaxonomy.test.ts'
  ],
  'kunRoute 的 HTTP 方法': [
    'app/api/utils/kunRoute.ts',
    'app/oidc/[...path]/route.ts'
  ],
  数据库运维脚本报的是物理列名: [
    'scripts/db/__tests__/migrationFiles.test.ts',
    'scripts/db/__tests__/runtime.db.test.ts',
    'scripts/db/lib/derivedColumns.ts'
  ],
  '说明改名本身, 或同时提到上面几种意思': [
    'AGENTS.md',
    'CLAUDE.md',
    'app/api/edit/create.ts',
    'config/api-rewrites.ts',
    'lint/kunInvariants.mjs'
  ],
  '版本号的 patch 位, 或依赖补丁': [
    'compose.yaml',
    'scripts/deployChain.ts',
    'server/search/__tests__/engineVersion.test.ts'
  ]
}
const BARE_PATCH_FILES = new Set(Object.values(BARE_PATCH).flat())

const trackedFiles = () =>
  execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0')
    .filter((file) => file && !SKIPPED.test(file))

const read = (file: string) => {
  try {
    return readFileSync(path.join(ROOT, file), 'utf8')
  } catch {
    // 工作区里删了、还没提交
    return ''
  }
}

const leftovers = (source: string) => {
  // 换成等长的空白, 行号不变
  const blank = (match: string) => match.replace(/[^\n]/g, ' ')
  const rest = ALLOWED.reduce(
    (text, [, pattern]) => text.replace(pattern, blank),
    source
  )
  return [...rest.matchAll(/[\w$]*patch[\w$]*/gi)].map((match) => ({
    word: match[0],
    line: rest.slice(0, match.index).split('\n').length
  }))
}

describe('patch 只指补丁与部分更新, 游戏条目叫 game', () => {
  const found = trackedFiles().flatMap((file) =>
    leftovers(read(file)).map((hit) => ({ file, ...hit }))
  )

  it('文件内容里没有把条目叫 patch 的名字', () => {
    expect(
      found
        .filter(
          ({ file, word }) =>
            !/^patch$/i.test(word) || !BARE_PATCH_FILES.has(file)
        )
        .map(({ file, line, word }) => `${file}:${line} ${word}`)
    ).toEqual([])
  })

  it('路径里没有 patch', () => {
    expect(trackedFiles().filter((file) => /patch/i.test(file))).toEqual([])
  })

  it('登记的文件都还用得上', () => {
    const used = new Set(found.map(({ file }) => file))
    expect([...BARE_PATCH_FILES].filter((file) => !used.has(file))).toEqual([])
  })

  it.each([
    ['const patchId = 1', ['patchId']],
    ['interface PatchResource {}', ['PatchResource']],
    ["kunFetchGet('/patch/comment')", ['patch']],
    ["kunFetchGet('/api/patch/comment')", ['patch']],
    ['const key = `patch:favorite:${uid}`', ['patch']],
    ["import { x } from '~/server/patch/cache'", ['patch']],
    ['return tx.patch.findMany()', ['patch']],
    ["{ section: 'patch' }", []],
    ['SELECT id, patch_id AS game_id FROM patch_comment', []],
    ['patchKunUser({ name })', []]
  ])('%s', (source, words) => {
    expect(leftovers(source).map(({ word }) => word)).toEqual(words)
  })
})
