import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'
import eslintConfig from '../../eslint.config.mjs'
import {
  TYPED_EXAMPLE_FILE,
  KUN_INVARIANTS,
  createKunInvariantRule
} from '../kunInvariants.mjs'
import { kunWithoutTypeInfo } from '../kunTypeAware.mjs'

const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const SELF = 'lint/__tests__/kunInvariants.test.ts'
// ESLint 首次加载整套配置与插件要数秒
const TIMEOUT = 60_000

// 样例路径多数是虚构的 (磁盘上没有这些文件), 类型服务找不到它们, 开着类型块连解析都过不了。
// 多数不变量只看语法, 所以用一个关掉类型块的 ESLint 实例 (见 lint/kunTypeAware.mjs)
const eslint = new ESLint({
  cwd: repoRoot,
  overrideConfig: [kunWithoutTypeInfo]
})
// 按类型认 Prisma 调用的几条 (样例落在 TYPED_EXAMPLE_FILE 这个真实的文件上) 用线上的配置原样跑
const typedEslint = new ESLint({ cwd: repoRoot })
const linterFor = (file: string) =>
  file === TYPED_EXAMPLE_FILE ? typedEslint : eslint

const reportsOf = async (
  linter: ESLint,
  code: string,
  file: string,
  ruleId: string
) => {
  const [result] = await linter.lintText(`${code}\n`, { filePath: file })
  return result.messages.filter((message) => message.ruleId === ruleId)
}

// 这条规则管不管某个路径 (files / ignores); 路径可以是虚构的
const isEnforcedAt = async (id: string, file: string) => {
  const config = await eslint.calculateConfigForFile(file)
  return config?.rules?.[`kun/${id}`]?.[0] === 2
}

// 已跟踪与未跟踪 (未被 gitignore) 的非 md 文件; 无命中时 git grep 以 1 退出
const grepRepo = (needle: string) => {
  try {
    return execFileSync(
      'git',
      [
        'grep',
        '--untracked',
        '-n',
        '-I',
        '-F',
        '-e',
        needle,
        '--',
        '.',
        ':!*.md',
        `:!${SELF}`
      ],
      { cwd: repoRoot, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }
    )
      .split('\n')
      .filter(Boolean)
  } catch (error) {
    if ((error as { status?: number }).status === 1) {
      return []
    }
    throw error
  }
}

describe('kun 不变量注册表', { timeout: TIMEOUT }, () => {
  it('id 唯一且都以 inv- 开头', () => {
    const ids = KUN_INVARIANTS.map((inv) => inv.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every((id) => /^inv-[a-z]+-\d+$/.test(id))).toBe(true)
  })

  it.each(KUN_INVARIANTS)(
    '$id: bad 样例必报, good 样例 0 报',
    async ({ id, examples }) => {
      const linter = linterFor(examples.file)
      expect(examples.bad.length).toBeGreaterThan(0)
      for (const bad of examples.bad) {
        const reports = await reportsOf(linter, bad, examples.file, `kun/${id}`)
        expect(reports.length, `bad 样例未报出: ${bad}`).toBeGreaterThan(0)
        expect(reports[0].message).toContain(id)
      }
      for (const good of examples.good) {
        const reports = await reportsOf(
          linter,
          good,
          examples.file,
          `kun/${id}`
        )
        expect(reports, `good 样例被误报: ${good}`).toEqual([])
      }
    }
  )

  // 防止后来的配置块把某条不变量关掉或降级
  it.each(KUN_INVARIANTS)(
    '$id 在真实配置下是 error',
    async ({ id, examples }) => {
      const config = await eslint.calculateConfigForFile(examples.file)
      expect(config?.rules?.[`kun/${id}`]?.[0]).toBe(2)
    }
  )

  // 按类型认 Prisma 调用的几条在没有类型信息时必须抛错, 不能悄悄不报 (那样 lint 照样全绿)。
  // 上面那个实例能跑, 是因为 kunWithoutTypeInfo 的 settings 明说了这里只试别的规则
  it('按类型执法的规则拿不到类型信息时抛错', async () => {
    const { languageOptions } = kunWithoutTypeInfo
    const untyped = new ESLint({
      cwd: repoRoot,
      overrideConfig: [{ files: ['**/*.ts'], languageOptions }],
      ruleFilter: ({ ruleId }) => ruleId === 'kun/inv-content-05'
    })

    await expect(
      untyped.lintText('export const a = 1\n', { filePath: TYPED_EXAMPLE_FILE })
    ).rejects.toThrow('kun/inv-content-05 需要类型信息')
  })

  // 测试做不了生产写入, 却常要直接摆数据、清数据 (inv-content-05/06、inv-audit-01、inv-points-02),
  // 输入夹具也常写 { ...baseInput, role: 2 } (inv-authz-03), 构造操作者要用 kunTestActor
  // (inv-authz-04), 拼 Cookie 头要写镜像 cookie 的名字 (inv-viewer-02), 路由与页面读取器要放在一起比
  // (inv-viewer-01), 索引查询的测试要直接调 queryGalgameIds (inv-search-02), 编译契约要看没转义的
  // 模式编译成什么 (inv-db-01);
  // 示例路径不在 __tests__ 下, 上面照常执行
  it.each([
    'inv-content-05',
    'inv-content-06',
    'inv-authz-03',
    'inv-authz-04',
    'inv-viewer-01',
    'inv-viewer-02',
    'inv-search-02',
    'inv-audit-01',
    'inv-points-02',
    'inv-db-01',
    'inv-date-01'
  ])('%s 不管 __tests__ 下的文件', async (id) => {
    const inv = KUN_INVARIANTS.find((item) => item.id === id)
    expect(inv?.examples.file).not.toContain('__tests__')
    expect(
      await isEnforcedAt(id, 'app/api/__tests__/kunInvariantExample.test.ts')
    ).toBe(false)
  })

  // 浏览器里的 fetch (kunFetch、Cap 的求解请求、Alist 取大小) 由浏览器自己管超时与取消, 不归这条管;
  // 服务端代码 (含 app 下默认是 Server Component 的页面与布局) 都要拦。作用域收窄或放宽都会让这条变红
  it('inv-outbound-01 只在服务端代码执法, 带 use client 的文件与封装自身放行', async () => {
    const inv = KUN_INVARIANTS.find((item) => item.id === 'inv-outbound-01')
    const [bad] = inv?.examples.bad ?? []
    const reportsAt = (file: string, code = bad) =>
      reportsOf(eslint, code, file, 'kun/inv-outbound-01')

    for (const file of [
      'utils/kunFetch.ts',
      'components/kun/auth/useKunCap.ts',
      'hooks/useKunKeyedQuery.ts',
      'config/kunInvariantExample.ts',
      'scripts/release/smoke.ts',
      'lib/http/kunOutboundFetch.ts',
      'server/__tests__/kunInvariantExample.test.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
    expect(
      await reportsAt(
        'app/(main)/kunInvariantExample/page.tsx',
        `'use client'\n${bad}`
      )
    ).toEqual([])
    for (const file of [
      'app/api/kunInvariantExample/route.ts',
      'app/oidc/kunInvariantExample/route.ts',
      'app/feed/route.tsx',
      'app/(main)/kunInvariantExample/actions.ts',
      'app/(main)/kunInvariantExample/page.tsx',
      'app/(main)/kunInvariantExample/layout.tsx',
      'app/(main)/kunInvariantExample/_data.ts',
      'app/sitemap.ts',
      'server/integrations/kunInvariantExample.ts',
      'lib/kunInvariantExample.ts',
      'middleware/kunInvariantExample.ts',
      'utils/actions/kunInvariantExample.ts',
      'prisma/kunInvariantExample.ts',
      'instrumentation.ts',
      'proxy.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
  })

  // 富文本的落点与「另起 root」各只留登记的那几个文件 (T59)。每个豁免文件旁边都配了一个同目录的
  // 虚构路径: 名单少一个、或被放宽成整个目录, 这条都会变红
  it('inv-richtext-01/02 只放行登记的文件', async () => {
    const cases = [
      {
        id: 'inv-richtext-01',
        allowed: [
          'components/kun/rich-text/KunRichText.tsx',
          'components/kun/editor/MarkdownEditor.tsx',
          'lib/mdx/element/KunCode.tsx',
          'components/admin/email/EmailPreview.tsx',
          'components/kun/JsonLd.tsx'
        ],
        banned: [
          'components/game/comment/CommentContent.tsx',
          'components/game/introduction/IntroductionTab.tsx',
          'components/game/resource-detail/ResourceDetail.tsx',
          'components/game/resource/kun/KunResourceDownload.tsx',
          'components/kun/rich-text/KunInvariantExample.tsx',
          'components/kun/editor/KunInvariantExample.tsx',
          'lib/mdx/element/KunInvariantExample.tsx',
          'components/admin/email/KunInvariantExample.tsx',
          'components/kun/KunInvariantExample.tsx',
          'app/(main)/kunInvariantExample/page.tsx'
        ]
      },
      {
        id: 'inv-richtext-02',
        allowed: ['components/game/introduction/IntroductionTab.tsx'],
        banned: [
          'components/game/comment/CommentContent.tsx',
          'components/kun/rich-text/KunRichText.tsx',
          'components/kun/milkdown/plugins/components/video/videoPlugin.tsx',
          'components/game/introduction/KunInvariantExample.tsx'
        ]
      }
    ]
    for (const { id, allowed, banned } of cases) {
      const inv = KUN_INVARIANTS.find((item) => item.id === id)
      const [bad] = inv?.examples.bad ?? []
      for (const file of allowed) {
        expect(await reportsOf(eslint, bad, file, `kun/${id}`), file).toEqual(
          []
        )
      }
      for (const file of banned) {
        expect(
          (await reportsOf(eslint, bad, file, `kun/${id}`)).length,
          file
        ).toBeGreaterThan(0)
      }
    }
  })

  // 表单三条 (T63) 各只放行自己登记的那一个文件: KunForm 自己画 <form>, kunKeyboard 自己比
  // 'Enter', useKunZodForm 自己接 resolver。豁免文件旁边配了同目录的虚构路径: 名单被放宽成
  // 整个目录、或作用域被收窄, 这条都会变红。资源表单自带的 resolver 是行内豁免, 路径本身照报
  it('inv-form-01/02/03 只放行登记的文件', async () => {
    const cases = [
      {
        id: 'inv-form-01',
        allowed: ['components/kun/form/KunForm.tsx'],
        banned: [
          'components/kun/form/KunInvariantExample.tsx',
          'components/login/Login.tsx',
          'app/oidc/interaction/[uid]/KunInvariantExample.tsx'
        ]
      },
      {
        id: 'inv-form-02',
        allowed: ['utils/kunKeyboard.ts'],
        banned: [
          'utils/kunInvariantExample.ts',
          'components/kun/form/KunListInput.tsx',
          'hooks/useKunInvariantExample.ts',
          'store/kunInvariantExample.ts',
          'lib/kunInvariantExample.ts',
          'app/(main)/kunInvariantExample/page.tsx'
        ]
      },
      {
        id: 'inv-form-03',
        allowed: ['components/kun/form/useKunZodForm.ts'],
        banned: [
          'components/kun/form/KunForm.tsx',
          'components/game/resource/form/resolver.ts',
          'components/settings/user/Email.tsx',
          'hooks/useKunInvariantExample.ts'
        ]
      }
    ]
    for (const { id, allowed, banned } of cases) {
      const inv = KUN_INVARIANTS.find((item) => item.id === id)
      const [bad] = inv?.examples.bad ?? []
      for (const file of allowed) {
        expect(await reportsOf(eslint, bad, file, `kun/${id}`), file).toEqual(
          []
        )
      }
      for (const file of banned) {
        expect(
          (await reportsOf(eslint, bad, file, `kun/${id}`)).length,
          file
        ).toBeGreaterThan(0)
      }
    }
  })

  // KunActor 只在服务端流动: 客户端的表单与 store 更新 ({ ...user, role }) 不归这条管。
  // 作用域收窄或放宽都会让这条变红
  it('inv-authz-03 只在服务端目录执法', async () => {
    const inv = KUN_INVARIANTS.find((item) => item.id === 'inv-authz-03')
    const [bad] = inv?.examples.bad ?? []
    const reportsAt = (file: string) =>
      reportsOf(eslint, bad, file, 'kun/inv-authz-03')

    for (const file of [
      'components/kun/KunInvariantExample.tsx',
      'store/kunInvariantExample.ts',
      'hooks/kunInvariantExample.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
    for (const file of [
      'app/api/kunInvariantExample.ts',
      'server/kunInvariantExample.ts',
      'middleware/kunInvariantExample.ts',
      'utils/actions/kunInvariantExample.ts',
      'lib/kunInvariantExample.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
  })

  // app/api 之外的 Route Handler (OIDC) 同样不在渲染过程里; 页面与页面读取器正是 fromHeaders 的用户
  it('inv-viewer-01 管 Route Handler、app/api 与 server, 不管页面', async () => {
    const inv = KUN_INVARIANTS.find((item) => item.id === 'inv-viewer-01')
    const [bad] = inv?.examples.bad ?? []
    const reportsAt = (file: string) =>
      reportsOf(eslint, bad, file, 'kun/inv-viewer-01')

    for (const file of [
      'app/api/home/service.ts',
      'server/game/cache.ts',
      'app/oidc/interaction/[uid]/confirm/route.ts',
      'app/feed/route.tsx',
      'app/opengraph-image.tsx',
      'app/sitemap.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    for (const file of [
      'app/page.tsx',
      'app/actions.ts',
      'app/admin/layout.tsx',
      'utils/actions/kunInvariantExample.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
  })

  // 流水的写者只在 server/points。全仓执法: components 下也有服务端组件, scripts 与 migration 下的
  // 一次性脚本同样连着库。作用域收窄、或放行被放宽到 server/ 整个目录, 这条都会变红
  it('inv-points-02 全仓执法, 只放过 server/points 与测试', async () => {
    expect(
      await isEnforcedAt('inv-points-02', 'server/points/account.ts')
    ).toBe(false)
    for (const file of [
      'app/api/user/moemoepoint/ledger/get.ts',
      'app/api/shop/order/service.ts',
      'app/shop/actions.ts',
      'app/(main)/kunInvariantExample/page.tsx',
      'components/kun/KunInvariantExample.tsx',
      'server/account/deleteAccount.ts',
      'server/shop/kunInvariantExample.ts',
      'lib/kunInvariantExample.ts',
      'utils/kunInvariantExample.ts',
      'scripts/kunInvariantExample.ts',
      'migration/kunInvariantExample/migrate.ts',
      'prisma/kunInvariantExample.ts',
      'middleware/kunInvariantExample.ts',
      'instrumentation.ts'
    ]) {
      expect(await isEnforcedAt('inv-points-02', file), file).toBe(true)
    }
  })

  // 管的是「谁在导入」: app/ 之外的一切源码, 不分服务端与客户端、应用代码与脚本
  it('inv-layer-01 管 app/ 之外的全部代码, 不管 app/ 自己与测试', async () => {
    const inv = KUN_INVARIANTS.find((item) => item.id === 'inv-layer-01')
    const [bad] = inv?.examples.bad ?? []
    const reportsAt = (file: string) =>
      reportsOf(eslint, bad, file, 'kun/inv-layer-01')

    for (const file of [
      'server/tasks/kunInvariantExample.ts',
      'lib/oidc/kunInvariantExample.ts',
      'middleware/kunInvariantExample.ts',
      'utils/actions/kunInvariantExample.ts',
      'components/kun/KunInvariantExample.tsx',
      'scripts/kunInvariantExample.ts',
      'migration/kunInvariantExample.ts',
      'proxy.ts',
      'instrumentation.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    for (const file of [
      'app/api/kunInvariantExample.ts',
      'app/(main)/kunInvariantExample/actions.ts',
      'app/page.tsx',
      'server/__tests__/kunInvariantExample.test.ts',
      '__tests__/kunInvariantExample.test.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
  })

  // 缓存模块按文件名认。server 下只认 cache.ts: server/cache 的原语与会话缓存本来就该读写 Redis
  it('inv-cache-02 管 app/api 与 server 下的缓存模块, 放过没迁的三个与 Redis 原语', async () => {
    const inv = KUN_INVARIANTS.find((item) => item.id === 'inv-cache-02')
    const [bad] = inv?.examples.bad ?? []
    const reportsAt = (file: string) =>
      reportsOf(eslint, bad, file, 'kun/inv-cache-02')

    for (const file of [
      'server/tag/cache.ts',
      'server/game/comment/cache.ts',
      'server/kunInvariantExample/cache.ts',
      'app/api/utils/galgameListCache.ts',
      'app/api/kunInvariantExample/cache.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    for (const file of [
      'server/game/cache.ts',
      'server/message/unread/cache.ts',
      'server/resource/pendingResourceCache.ts',
      'server/cache/jsonCache.ts',
      'server/auth/sessionCache.ts',
      'app/api/tag/route.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
  })

  // 读这两个 cookie 的代码可以写在任何会在服务端执行的文件里, 包括 components 下的服务端组件
  it('inv-viewer-02 全仓执法, 只放过 context.ts', async () => {
    const inv = KUN_INVARIANTS.find((item) => item.id === 'inv-viewer-02')
    const [bad] = inv?.examples.bad ?? []
    const reportsAt = (file: string) =>
      reportsOf(eslint, bad, file, 'kun/inv-viewer-02')

    for (const file of [
      'components/kun/KunInvariantExample.tsx',
      'proxy.ts',
      'constants/kunInvariantExample.ts',
      'server/viewer/fromHeaders.ts',
      'scripts/kunInvariantExample.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    expect(await reportsAt('server/viewer/context.ts')).toEqual([])
  })

  // 读开关的只有引擎选择那一个文件; 测试靠 vi.mock 换掉整个模块, 不导入它, 所以不另外放行
  it('inv-search-01 全仓执法, 只放过 server/search/failure.ts', async () => {
    const inv = KUN_INVARIANTS.find((item) => item.id === 'inv-search-01')
    const [bad] = inv?.examples.bad ?? []
    const reportsAt = (file: string) =>
      reportsOf(eslint, bad, file, 'kun/inv-search-01')

    for (const file of [
      'app/api/galgame/service.ts',
      'app/api/search/route.ts',
      'server/galgame/search.ts',
      'server/search/query.ts',
      'scripts/kunInvariantExample.ts',
      'app/api/__tests__/kunInvariantExample.test.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    expect(await reportsAt('server/search/failure.ts')).toEqual([])
  })

  // 新入口 (路由、别的 service、页面读取器、定时任务) 不能直接拿索引查询去用
  it('inv-search-02 只放过登记的四个调用方', async () => {
    const inv = KUN_INVARIANTS.find((item) => item.id === 'inv-search-02')
    const [bad] = inv?.examples.bad ?? []
    const reportsAt = (file: string) =>
      reportsOf(eslint, bad, file, 'kun/inv-search-02')

    for (const file of [
      'app/api/search/route.ts',
      'app/api/home/service.ts',
      'app/galgame/actions.ts',
      'server/galgame/cards.ts',
      'server/tasks/kunInvariantExample.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    for (const file of [
      'server/galgame/search.ts',
      'app/api/galgame/service.ts',
      'app/api/tag/galgame/service.ts',
      'app/api/company/galgame/service.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
  })

  // 解码入口只在 server/image; 业务目录 (路由、定时任务、脚本) 一律不许直接拿 sharp 去解码
  it('inv-image-01 只放过 server/image、instrumentation.ts 与测试', async () => {
    const reportsAt = (file: string) =>
      reportsOf(eslint, "import sharp from 'sharp'", file, 'kun/inv-image-01')

    for (const file of [
      'app/api/user/image/_upload.ts',
      'app/api/edit/_upload.ts',
      'server/tasks/moderationTask.ts',
      'server/storage/gameBanner.ts',
      'scripts/kunInvariantExample.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    for (const file of [
      'server/image/pipeline.ts',
      'server/image/transcode.ts',
      'instrumentation.ts',
      'app/api/edit/__tests__/_upload.test.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
  })

  // 放行的四个文件旁边都配了同目录的路径: 名单被放宽成 app/、对照页、toast 或 config 整个目录, 这条会变红
  it('inv-ui-01 只放过 components/ui、两个 Provider、toast 的播报、语言裁剪的配置与测试', async () => {
    const reportsAt = (file: string) =>
      reportsOf(
        eslint,
        "import { I18nProvider } from 'react-aria-components'",
        file,
        'kun/inv-ui-01'
      )

    for (const file of [
      'app/layout.tsx',
      'app/kunInvariantExample.tsx',
      'tools/ui-gallery/app/page.tsx',
      'tools/ui-gallery/app/kunInvariantExample.tsx',
      'components/kun/toast/KunToaster.tsx',
      'components/kun/toast/kunInvariantExample.ts',
      'components/kun/KunInvariantExample.tsx',
      'hooks/kunInvariantExample.ts',
      'config/kunInvariantExample.ts',
      'next.config.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    for (const file of [
      'components/ui/Select.tsx',
      'components/ui/overlay/PositionedOverlay.tsx',
      'app/providers.tsx',
      'tools/ui-gallery/app/GalleryProviders.tsx',
      'components/kun/toast/announcement.ts',
      'config/react-aria-locales.ts',
      'components/kun/__tests__/kunInvariantExample.test.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
  })

  // components/ui 里的别的模块也不许另造下拉 (components/ui 之外 inv-ui-01 也会报)
  it('inv-ui-02 只放过 Select.tsx 与测试', async () => {
    const reportsAt = (file: string) =>
      reportsOf(
        eslint,
        "import { useSelectState } from 'react-stately'",
        file,
        'kun/inv-ui-02'
      )

    for (const file of [
      'components/ui/Listbox.tsx',
      'components/ui/listView.tsx',
      'components/ui/Autocomplete.tsx',
      'components/admin/kunInvariantExample.tsx'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    for (const file of [
      'components/ui/Select.tsx',
      'components/ui/__tests__/Select.test.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
  })

  it('inv-ui-03 只放过 Image.tsx 与测试', async () => {
    const reportsAt = (file: string) =>
      reportsOf(
        eslint,
        "import { v2Image } from './v2/image.gen'",
        file,
        'kun/inv-ui-03'
      )

    for (const file of [
      'components/ui/Avatar.tsx',
      'components/ui/kunInvariantExample.tsx',
      'components/doc/Card.tsx'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    for (const file of [
      'components/ui/Image.tsx',
      'components/ui/__tests__/Image.test.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
  })

  // 读取口只有登记的那两个文件, 放行的还有构建期的入口与脚本。每个放行的文件旁边都配了同目录的
  // 虚构路径: 名单被放宽成整个 config/ 或 validations/, 这条会变红
  it('inv-config-01 全仓执法, 只放行登记的读取口、构建入口、脚本与测试', async () => {
    const inv = KUN_INVARIANTS.find((item) => item.id === 'inv-config-01')
    const [bad] = inv?.examples.bad ?? []
    const reportsAt = (file: string, code = bad) =>
      reportsOf(eslint, code, file, 'kun/inv-config-01')

    for (const file of [
      'config/env.public.ts',
      'config/env.server.ts',
      'validations/dotenv-check.ts',
      'next.config.ts',
      'prisma.config.ts',
      'instrumentation.ts',
      'ecosystem.config.cjs',
      'scripts/release/smoke.ts',
      'scripts/release/layout.cjs',
      'migration/kunInvariantExample.ts',
      'server/__tests__/kunInvariantExample.test.ts'
    ]) {
      expect(await reportsAt(file), file).toEqual([])
    }
    for (const file of [
      'config/oidc.ts',
      'kunInvariantExample.config.cjs',
      'lib/kunInvariantExample.cjs',
      'config/kunInvariantExample.ts',
      'validations/env-schema.ts',
      'validations/kunInvariantExample.ts',
      'utils/kunFetch.ts',
      'components/kun/KunInvariantExample.tsx',
      'constants/email/kunInvariantExample.ts',
      'middleware/kunInvariantExample.ts',
      'lib/kunInvariantExample.ts',
      'server/auth/kunInvariantExample.ts',
      'app/api/kunInvariantExample/route.ts',
      'app/(main)/kunInvariantExample/page.tsx',
      'proxy.ts'
    ]) {
      expect((await reportsAt(file)).length, file).toBeGreaterThan(0)
    }
    // 客户端组件里判断开发环境也走读取口, 不就地读 NODE_ENV
    expect(
      (
        await reportsAt(
          'components/kun/KunInvariantExample.tsx',
          "'use client'\nexport const isDev = process.env.NODE_ENV === 'development'"
        )
      ).length
    ).toBeGreaterThan(0)
  })

  // 管的是查询与查询片段能落脚的目录。客户端目录里的 offset 是别的东西; scripts/ 是批处理, 按主键
  // 分批。写 offset 的只有原语自己。作用域收窄或放宽都会让这条变红
  it('inv-page-01 管服务端目录, 只放过 offsetPage.ts 与测试', async () => {
    const enforcedAt = (file: string) => isEnforcedAt('inv-page-01', file)

    for (const file of [
      'app/api/kunInvariantExample.ts',
      'app/kunInvariantExample/actions.ts',
      'server/galgame/kunInvariantExample.ts',
      'server/db/kunInvariantExample.ts',
      'lib/kunInvariantExample.ts',
      'utils/kunInvariantExample.ts',
      'constants/api/kunInvariantExample.ts',
      'middleware/kunInvariantExample.ts',
      'prisma/kunInvariantExample.ts'
    ]) {
      expect(await enforcedAt(file), file).toBe(true)
    }
    for (const file of [
      'server/db/offsetPage.ts',
      'app/api/__tests__/kunInvariantExample.test.ts',
      'components/kun/KunInvariantExample.tsx',
      'hooks/kunInvariantExample.ts',
      'store/kunInvariantExample.ts',
      'validations/kunInvariantExample.ts',
      'scripts/kunInvariantExample.ts'
    ]) {
      expect(await enforcedAt(file), file).toBe(false)
    }
  })

  // 模式只能在 likePattern.ts 造, 那里自己不调 .like / .ilike, 所以也不必放行
  it('inv-db-01 全仓执法, 只放过测试', async () => {
    for (const file of [
      'app/api/edit/duplicate/route.ts',
      'server/db/likePattern.ts',
      'server/db/kunInvariantExample.ts',
      'server/galgame/kunInvariantExample.ts',
      'scripts/kunInvariantExample.ts',
      'migration/kunInvariantExample.ts',
      'lib/kunInvariantExample.ts'
    ]) {
      expect(await isEnforcedAt('inv-db-01', file), file).toBe(true)
    }
    expect(
      await isEnforcedAt(
        'inv-db-01',
        'prisma/__tests__/compile-contract.test.ts'
      )
    ).toBe(false)
  })

  // 这正是不用核心 no-restricted-* 承载不变量的原因: flat config 里后出现的同名规则
  // 带选项即整体替换。每条不变量各占一个 id 之后, 别人再怎么用核心规则都盖不到它
  it('后来的核心 no-restricted-* 块覆盖不了已登记的不变量', async () => {
    const withLaterBlocks = new ESLint({
      cwd: repoRoot,
      overrideConfig: [
        kunWithoutTypeInfo,
        {
          files: ['components/**'],
          rules: {
            'no-restricted-imports': [
              'error',
              { paths: [{ name: 'kun-unrelated-package' }] }
            ],
            'no-restricted-syntax': [
              'error',
              { selector: 'WithStatement', message: 'unrelated' }
            ]
          }
        }
      ]
    })
    const file = 'components/kun/KunInvariantExample.tsx'

    expect(
      await reportsOf(
        withLaterBlocks,
        "import { useRouter } from '@bprogress/next'",
        file,
        'kun/inv-bundle-02'
      )
    ).toHaveLength(1)
    expect(
      await reportsOf(
        withLaterBlocks,
        "import { z } from 'zod'",
        file,
        'kun/inv-bundle-01'
      )
    ).toHaveLength(1)
  })

  it('仓库内出现的每个 inv-* 都能在注册表里解析', () => {
    const known = new Set<string>(KUN_INVARIANTS.map((inv) => inv.id))
    const unknown = grepRepo('inv-').flatMap((line) =>
      (line.match(/\binv-[a-z]+-\d+\b/g) ?? [])
        .filter((id) => !known.has(id))
        .map((id) => `${id} ← ${line.slice(0, 120)}`)
    )
    expect(unknown).toEqual([])
  })

  // 任何配置块都不得把某条不变量关掉或降级, 哪怕只对一部分文件: 上面那条只查了
  // 示例文件所在的路径, 这条查的是组合后的每一个配置对象
  it('没有配置块把 kun/* 规则设为 error 以外的级别', () => {
    const downgraded = (
      eslintConfig as Array<{
        files?: unknown
        rules?: Record<string, unknown>
      }>
    ).flatMap((config) =>
      Object.entries(config.rules ?? {})
        .filter(([rule, value]) => {
          const severity = Array.isArray(value) ? value[0] : value
          return (
            rule.startsWith('kun/') && severity !== 'error' && severity !== 2
          )
        })
        .map(([rule, value]) => ({ rule, value, files: config.files }))
    )
    expect(downgraded).toEqual([])
  })

  // 行内指令 (eslint-disable* 与 /* eslint rule: off */) 提到 kun/inv-* 时, 原因必须
  // 与指令写在同一行
  it('每条针对 kun/inv-* 的行内 eslint 指令都带 -- 原因', () => {
    const withoutReason = grepRepo('kun/inv-').filter(
      (line) => /(\/\/|\/\*)\s*eslint\b/.test(line) && !/\s--\s+\S/.test(line)
    )
    expect(withoutReason).toEqual([])
  })
})

// 只管某几个文件的不变量 (files 里不带通配符的条目): 文件改名或挪走之后规则不再匹配任何东西,
// lint 照样全绿
describe('kun 不变量的作用范围', () => {
  it('files 里写死的路径都还存在', () => {
    const missing = KUN_INVARIANTS.flatMap((inv) =>
      (inv.files ?? [])
        .filter((file) => !/[*?{[]/.test(file))
        .filter((file) => !existsSync(join(repoRoot, file)))
        .map((file) => `${inv.id}: ${file}`)
    )
    expect(missing).toEqual([])
  })
})

// 基线按「路径 + 规则 + 条数」记账。删掉文件后 lint 不会报残留的条目, 日后同路径的
// 新文件会白得这些额度; 所以删文件、改名之后必须跑 pnpm lint:prune
describe('lint 抑制基线', () => {
  it('基线里的每个路径都还存在', () => {
    const suppressions = JSON.parse(
      readFileSync(join(repoRoot, 'eslint-suppressions.json'), 'utf-8')
    ) as Record<string, unknown>
    const missing = Object.keys(suppressions).filter(
      (file) => !existsSync(join(repoRoot, file))
    )
    expect(missing).toEqual([])
  })

  // 方向规则上线时零违规: 基线里出现它的条目 (例如跑了 eslint --suppress-all) 等于悄悄开了一条反向边
  it('基线里没有 kun/inv-layer-01 的条目', () => {
    const suppressions = JSON.parse(
      readFileSync(join(repoRoot, 'eslint-suppressions.json'), 'utf-8')
    ) as Record<string, Record<string, unknown>>
    const exempted = Object.entries(suppressions)
      .filter(([, rules]) => 'kun/inv-layer-01' in rules)
      .map(([file]) => file)
    expect(exempted).toEqual([])
  })
})

describe('kun 不变量规则工厂', { timeout: TIMEOUT }, () => {
  const probeId = 'inv-probe-01'
  const probeFile = 'utils/kunInvariantProbe.ts'
  const linterFor = (
    enforce: Parameters<typeof createKunInvariantRule>[0]['enforce']
  ) =>
    new ESLint({
      cwd: repoRoot,
      overrideConfig: [
        kunWithoutTypeInfo,
        {
          plugins: {
            kunProbe: {
              rules: {
                [probeId]: createKunInvariantRule({
                  id: probeId,
                  aliases: ['P1'],
                  statement: 'statement',
                  reason: 'reason',
                  removeWhen: 'never',
                  enforce,
                  examples: { file: probeFile, bad: [], good: [] }
                })
              }
            }
          },
          rules: { [`kunProbe/${probeId}`]: 'error' }
        }
      ]
    })
  const count = async (linter: ESLint, code: string) =>
    (await reportsOf(linter, code, probeFile, `kunProbe/${probeId}`)).length

  it('import 类按来源精确匹配, 支持正则与再导出, 不查动态 import', async () => {
    const linter = linterFor({
      kind: 'import',
      sources: ['exact-package', /^@scope\//]
    })

    expect(await count(linter, "import a from 'exact-package'")).toBe(1)
    expect(await count(linter, "import a from 'exact-package/sub'")).toBe(0)
    expect(await count(linter, "import { b } from '@scope/anything'")).toBe(1)
    expect(await count(linter, "export { b } from 'exact-package'")).toBe(1)
    expect(await count(linter, "export * from 'exact-package'")).toBe(1)
    expect(await count(linter, "import 'exact-package'")).toBe(1)
    expect(await count(linter, 'export const local = 1')).toBe(0)
    expect(
      await count(linter, "export const lazy = () => import('exact-package')")
    ).toBe(0)
  })

  it('allowTypeImports 放行整句 type 导入', async () => {
    const strict = linterFor({ kind: 'import', sources: ['exact-package'] })
    const lenient = linterFor({
      kind: 'import',
      sources: ['exact-package'],
      allowTypeImports: true
    })
    const typeImport = "import type { T } from 'exact-package'"

    expect(await count(strict, typeImport)).toBe(1)
    expect(await count(lenient, typeImport)).toBe(0)
    expect(await count(lenient, "import { v } from 'exact-package'")).toBe(1)
    // 全部成员都带 type 的行内写法同样被整句擦除; 混有值成员则不放行
    expect(
      await count(lenient, "import { type A, type B } from 'exact-package'")
    ).toBe(0)
    expect(
      await count(lenient, "import { type A, v } from 'exact-package'")
    ).toBe(1)
  })

  it('importNames 只拦指定成员', async () => {
    const linter = linterFor({
      kind: 'import',
      sources: ['exact-package'],
      importNames: ['banned', 'default']
    })

    expect(await count(linter, "import { banned } from 'exact-package'")).toBe(
      1
    )
    expect(
      await count(linter, "import { banned as ok } from 'exact-package'")
    ).toBe(1)
    expect(await count(linter, "import fallback from 'exact-package'")).toBe(1)
    expect(await count(linter, "import { allowed } from 'exact-package'")).toBe(
      0
    )
    expect(await count(linter, "import * as all from 'exact-package'")).toBe(0)
    // 字符串字面量成员名、以及会把被禁成员一并转出去的 export *
    expect(
      await count(linter, "import { 'banned' as ok } from 'exact-package'")
    ).toBe(1)
    expect(await count(linter, "export * from 'exact-package'")).toBe(1)
    expect(await count(linter, "export { allowed } from 'exact-package'")).toBe(
      0
    )
  })

  it('带 g 标志的正则来源不跨调用带状态', async () => {
    const linter = linterFor({ kind: 'import', sources: [/^stateful-/g] })
    const code = [1, 2, 3, 4]
      .map((n) => `import m${n} from 'stateful-package'`)
      .join('\n')

    expect(await count(linter, code)).toBe(4)
  })

  // 模板字符串按插值换成 $1 后的整串匹配: 被插值切开的一句 SQL 不会漏掉后半句
  it('syntax 类的 strings 匹配字符串字面量与整个模板字符串', async () => {
    const linter = linterFor({
      kind: 'syntax',
      selectors: [],
      strings: [/SET a = \$1, b\b/g]
    })

    expect(await count(linter, "export const q = 'SET a = $1, b = 2'")).toBe(1)
    expect(
      await count(
        linter,
        'export const q = (x: number) => `SET a = ${x}, b = 2`'
      )
    ).toBe(1)
    expect(
      await count(
        linter,
        'export const q = (x: number) => sql`SET a = ${x}, b = 2`'
      )
    ).toBe(1)
    expect(
      await count(linter, 'export const q = (x: number) => `SET a = ${x}`')
    ).toBe(0)
    // 带 g 标志的正则不跨节点带状态
    expect(
      await count(
        linter,
        "export const p = 'SET a = $1, b'\nexport const q = 'SET a = $1, b'"
      )
    ).toBe(2)
  })

  it('报错信息带 id、别名、理由与移除条件', async () => {
    const linter = linterFor({
      kind: 'syntax',
      selectors: ['DebuggerStatement']
    })
    const [report] = await reportsOf(
      linter,
      'debugger',
      probeFile,
      `kunProbe/${probeId}`
    )

    expect(report.message).toBe(
      'inv-probe-01（P1）：statement。理由：reason；移除条件：never'
    )
  })
})
