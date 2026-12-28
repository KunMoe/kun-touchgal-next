import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { KUN_CAPABILITY } from '~/constants/permission'
import { KUN_ROLE } from '~/constants/role'
import { ADMIN_AUDIT_ACTIONS } from '~/server/audit/adminAudit'
import type { AdminAuditAction } from '~/server/audit/adminAudit'

// 全站 Route Handler 的访问清单 (T10)。kun/inv-route-01 要求每个导出的 HTTP 方法都由
// kunRoute.<method>({ ... }) 定义、访问相关的字段都是字面量, 所以这里静态读源码就能拿到
// 全部声明, 不必 import 路由模块 (那会连带加载 prisma、redis 与各家 SDK)。
// 清单本身写进 __snapshots__/routeManifest.txt: 任何访问级别、能力、遗留文案的变化都会出现在
// 那个文件的 diff 里, 必须由评审者看过再更新 (vitest -u)。请求体的字节预算 (maxBytes) 也记在这里

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

interface RouteDecl {
  file: string
  path: string
  exportName: string
  method: string | null
  auth: string | null
  capability: string | null
  order: string | null
  form: boolean
  // 请求体的字节预算 (constants/bodyBudget.ts), 记源码原文; 没写的是 null (JSON 取默认值)
  maxBytes: string | null
  legacyDeny: Record<string, string>
  // 频率预算的策略名 (server/abuse/policies.ts); 不是字面量的元素记成 <非字面量>
  abuse: string[]
  // 管理审计的声明 (server/audit/adminAudit.ts): 记在哪些动作名下, 或不留痕的理由; 没写是 null
  audit: { actions: string[] } | { exempt: string } | null
}

const literalText = (node: ts.Expression): string | null => {
  if (ts.isStringLiteralLike(node) || ts.isNumericLiteral(node)) {
    return node.text
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) {
    return 'true'
  }
  return null
}

const readDef = (object: ts.ObjectLiteralExpression) => {
  const fields = new Map<string, ts.Expression>()
  for (const property of object.properties) {
    if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name)) {
      fields.set(property.name.text, property.initializer)
    }
    // 简写 ({ abuse }) 的值是个标识符: 记下它, 读出来就是非字面量, 而不是当成没写
    if (ts.isShorthandPropertyAssignment(property)) {
      fields.set(property.name.text, property.name)
    }
  }
  const text = (key: string) => {
    const value = fields.get(key)
    return value ? literalText(value) : null
  }
  const legacyDeny: Record<string, string> = {}
  const deny = fields.get('legacyDeny')
  if (deny && ts.isObjectLiteralExpression(deny)) {
    for (const property of deny.properties) {
      if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name)) {
        legacyDeny[property.name.text] =
          literalText(property.initializer) ?? '<非字面量>'
      }
    }
  }
  const abuse = fields.get('abuse')
  const audit = fields.get('audit')
  const exempt =
    audit && ts.isObjectLiteralExpression(audit)
      ? audit.properties.find(
          (property): property is ts.PropertyAssignment =>
            ts.isPropertyAssignment(property) &&
            ts.isIdentifier(property.name) &&
            property.name.text === 'exempt'
        )
      : undefined
  return {
    auth: text('auth'),
    capability: text('capability'),
    order: text('order'),
    form: text('form') === 'true',
    maxBytes: fields.get('maxBytes')?.getText() ?? null,
    legacyDeny,
    abuse: !abuse
      ? []
      : ts.isArrayLiteralExpression(abuse)
        ? abuse.elements.map((element) =>
            ts.isStringLiteralLike(element) ? element.text : '<非字面量>'
          )
        : ['<非字面量>'],
    audit: !audit
      ? null
      : ts.isArrayLiteralExpression(audit)
        ? {
            actions: audit.elements.map((element) =>
              ts.isStringLiteralLike(element) ? element.text : '<非字面量>'
            )
          }
        : exempt
          ? { exempt: literalText(exempt.initializer) ?? '<非字面量>' }
          : { actions: ['<非字面量>'] }
  }
}

const routePathOf = (file: string) =>
  file.replace(/^app/, '').replace(/\/route\.ts$/, '') || '/'

const collectRoutes = () => {
  const files = globSync('app/**/route.ts', { cwd: repoRoot }).sort()
  const decls: RouteDecl[] = []
  const unmigrated: string[] = []
  for (const file of files) {
    const source = ts.createSourceFile(
      file,
      readFileSync(`${repoRoot}/${file}`, 'utf-8'),
      ts.ScriptTarget.Latest,
      true
    )
    let usesKunRoute = false
    let exportsHandler = false
    for (const statement of source.statements) {
      if (
        !ts.isVariableStatement(statement) ||
        !statement.modifiers?.some(
          (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
        )
      ) {
        if (
          ts.isFunctionDeclaration(statement) &&
          statement.name &&
          /^(GET|HEAD|POST|PUT|DELETE|PATCH|OPTIONS)$/.test(statement.name.text)
        ) {
          exportsHandler = true
        }
        continue
      }
      for (const declaration of statement.declarationList.declarations) {
        if (
          !ts.isIdentifier(declaration.name) ||
          !/^(GET|HEAD|POST|PUT|DELETE|PATCH|OPTIONS)$/.test(
            declaration.name.text
          )
        ) {
          continue
        }
        exportsHandler = true
        const init = declaration.initializer
        if (
          !init ||
          !ts.isCallExpression(init) ||
          !ts.isPropertyAccessExpression(init.expression) ||
          !ts.isIdentifier(init.expression.expression) ||
          init.expression.expression.text !== 'kunRoute'
        ) {
          continue
        }
        usesKunRoute = true
        const [def] = init.arguments
        decls.push({
          file,
          path: routePathOf(file),
          exportName: declaration.name.text,
          method: init.expression.name.text,
          ...(def && ts.isObjectLiteralExpression(def)
            ? readDef(def)
            : {
                auth: null,
                capability: null,
                order: null,
                form: false,
                maxBytes: null,
                legacyDeny: {},
                abuse: [],
                audit: null
              })
        })
      }
    }
    if (exportsHandler && !usesKunRoute) {
      unmigrated.push(file)
    }
  }
  return { files, decls, unmigrated }
}

const { files, decls, unmigrated } = collectRoutes()

const keyOf = (decl: RouteDecl) => `${decl.exportName} ${decl.path}`

// 对游客开放 (public: 不读会话; optional: 读会话但游客也放行) 的入口, 逐条写明理由。
// 新增或放宽一个入口必须在这里登记; 「待裁定」的条目由站长裁定后改一个字面量
const GUEST_ACCESS: Record<string, string> = {
  'POST /api/auth/captcha/challenge': '人机验证挑战签发, 登录前使用',
  'POST /api/auth/captcha/redeem': '人机验证兑换, 登录前使用',
  'GET /api/auth/check-temp-token': '认的是 2FA 临时令牌, 登录第二步使用',
  'POST /api/auth/email-notice/disable': '凭邮件里的退订令牌退订',
  'GET /api/auth/email-notice/one-click':
    '邮件头里的一键退订地址被当成普通链接打开时, 转到退订页',
  'POST /api/auth/email-notice/one-click':
    '邮箱服务商代收件人一键退订, 凭地址里的退订令牌',
  'POST /api/auth/login': '登录',
  'POST /api/auth/register': '注册',
  'POST /api/auth/send-register-code': '注册验证码',
  'POST /api/auth/verify-2fa': '认的是 2FA 临时令牌, 登录第二步',
  'POST /api/forgot/request': '找回密码',
  'POST /api/forgot/reset': '找回密码 (凭邮件里的重置令牌)',
  'GET /api/apply/status': '能不能申请成为创作者, 游客回 guest',
  'GET /api/company': '会社详情, 会社页对游客公开',
  'GET /api/company/all': '会社列表, 会社页对游客公开',
  'GET /api/company/galgame': '会社下的作品列表, 按请求视角过滤',
  'POST /api/company/search': '会社搜索建议',
  'GET /api/edit/duplicate': '查重探测, 只回已存在条目的 uniqueId',
  'GET /api/galgame': '作品列表, 按请求视角过滤',
  'GET /api/home': '首页, 按请求视角过滤',
  'GET /api/home/random': '首页随机作品, 按请求视角过滤',
  'GET /api/health': '部署闸门与金丝雀确认进程跑的是哪个发布, 只回发布 id',
  'GET /api/game': '作品详情, 按请求视角过滤; 登录者另带收藏等个人字段',
  'GET /api/game/resource': '作品页的资源列表; 登录者看得到自己待审核的资源',
  'PUT /api/game/resource/download': '下载计数, 游客按 IP 去重',
  'GET /api/game/moyu': '作品页补丁分区的鲲补丁列表, 作品页对游客公开',
  'GET /api/resource': '资源列表, 按请求视角过滤',
  'POST /api/search': '搜索, 按请求视角过滤',
  'POST /api/search/tag':
    '搜索页的标签建议, 搜索页对游客公开; 登录用户不出自己屏蔽的标签',
  'GET /api/site/config':
    '对所有访客都一样的站点配置 (外链策略), 游客页面上的链接也要用; 不读会话',
  'GET /api/tag': '待裁定 X01-03: 标签详情, 标签页对游客隐藏而本接口不拦',
  'GET /api/tag/galgame':
    '待裁定 X01-03: 标签下的作品列表, 标签页对游客隐藏而本接口不拦',
  'POST /api/message': '已停用的桩, 固定回提示文案',
  'POST /api/upload/resource': '已废弃的桩, 固定回 410',
  'GET /api/user/profile/floating':
    '用户悬浮名片, 游客可见的作品页、评论区上也会弹出',
  'GET /api/user/setting/2fa/status': '游客回固定的「未启用」, 不带任何数据',
  'GET /api/user/session':
    '会话探测, 自己解析令牌以区分无效 (401) 与暂时不可用 (503)',
  'POST /api/user/status/logout':
    '登出, 自己验签: 会话服务不可用时也要清得掉本机的 cookie',
  'GET /api/user/setting/email/revert': '凭邮件里的一次性撤销令牌',
  'POST /api/user/setting/email/revert': '凭邮件里的一次性撤销令牌',
  'GET /oidc/[...path]': 'oidc-provider 透传, 按协议认客户端与 provider 会话',
  'POST /oidc/[...path]': 'oidc-provider 透传',
  'PUT /oidc/[...path]': 'oidc-provider 透传',
  'DELETE /oidc/[...path]': 'oidc-provider 透传',
  'PATCH /oidc/[...path]': 'oidc-provider 透传',
  'HEAD /oidc/[...path]': 'oidc-provider 透传',
  'OPTIONS /oidc/[...path]': 'oidc-provider 透传',
  'GET /oidc/interaction/[uid]/confirm': '未登录时转本站登录页',
  'POST /oidc/interaction/[uid]/confirm':
    '站点登录态与 SSO 会话不一致时以 login_required 结束授权; 站点会话不可用时退回同意页'
}

// 前缀下的入口不得低于这里的要求; 例外逐条写理由
const PREFIX_POLICY: {
  prefix: string
  capability?: string
  except: Record<string, string>
}[] = [
  { prefix: '/api/admin/', capability: 'admin.access', except: {} },
  {
    prefix: '/api/user/setting/',
    except: {
      'GET /api/user/setting/2fa/status':
        '游客回固定的「未启用」, 不带任何数据',
      'GET /api/user/setting/email/revert': '凭邮件里的一次性撤销令牌',
      'POST /api/user/setting/email/revert': '凭邮件里的一次性撤销令牌'
    }
  },
  {
    prefix: '/api/message/',
    except: {}
  },
  {
    prefix: '/api/upload/',
    except: { 'POST /api/upload/resource': '已废弃的桩, 固定回 410' }
  }
]

// legacyDeny 是迁移期保留的漂移文案, 只减不增: 统一文案时同步调低
const LEGACY_DENY_BUDGET = 11

const formatDecl = (decl: RouteDecl) =>
  [
    keyOf(decl).padEnd(56),
    decl.auth,
    decl.capability && `capability=${decl.capability}`,
    decl.order && `order=${decl.order}`,
    decl.form && 'form',
    decl.maxBytes && `maxBytes=${decl.maxBytes}`,
    ...Object.entries(decl.legacyDeny).map(
      ([key, value]) => `legacyDeny.${key}=${value}`
    ),
    decl.abuse.length > 0 && `abuse=${decl.abuse.join(',')}`,
    decl.audit &&
      ('actions' in decl.audit
        ? `audit=${decl.audit.actions.join(',')}`
        : `audit=exempt(${decl.audit.exempt})`)
  ]
    .filter(Boolean)
    .join(' ')

describe('Route Handler 访问清单', () => {
  it('读到了全部 route 文件', () => {
    expect(files.length).toBeGreaterThan(100)
    expect(decls.length).toBeGreaterThan(0)
  })

  it('每个导出 HTTP 方法的 route 文件都由 kunRoute 定义', () => {
    expect(unmigrated).toEqual([])
  })

  it('导出名与 kunRoute 的方法一致, 访问字段都是字面量', () => {
    for (const decl of decls) {
      expect(decl.method?.toUpperCase(), keyOf(decl)).toBe(decl.exportName)
      expect(['public', 'optional', 'user'], keyOf(decl)).toContain(decl.auth)
      if (decl.capability !== null) {
        expect(decl.auth, keyOf(decl)).toBe('user')
      }
      expect(decl.abuse, keyOf(decl)).not.toContain('<非字面量>')
    }
  })

  it('对游客开放的入口恰好是登记过理由的那些', () => {
    const open = decls
      .filter((decl) => decl.auth === 'public' || decl.auth === 'optional')
      .map(keyOf)
      .sort()
    expect(open).toEqual(Object.keys(GUEST_ACCESS).sort())
  })

  it.each(PREFIX_POLICY)('$prefix 下的入口不低于前缀要求', (policy) => {
    const violations = decls
      .filter(
        (decl) =>
          decl.path.startsWith(policy.prefix) && !(keyOf(decl) in policy.except)
      )
      .filter(
        (decl) =>
          decl.auth !== 'user' ||
          (policy.capability !== undefined &&
            decl.capability !== policy.capability)
      )
      .map(formatDecl)
    expect(violations).toEqual([])
    for (const key of Object.keys(policy.except)) {
      expect(decls.map(keyOf), `例外条目已不存在: ${key}`).toContain(key)
    }
  })

  it('legacyDeny 只减不增', () => {
    const count = decls.filter(
      (decl) => Object.keys(decl.legacyDeny).length > 0
    ).length
    expect(count).toBeLessThanOrEqual(LEGACY_DENY_BUDGET)
  })

  it('清单快照 (改访问声明须同步更新并经评审)', async () => {
    await expect(`${decls.map(formatDecl).join('\n')}\n`).toMatchFileSnapshot(
      './__snapshots__/routeManifest.txt'
    )
  })
})

// 管理审计的覆盖 (T58)。「这个特权入口要不要留痕」以前全凭写的人记得: OIDC 客户端管理上线时
// 三个写入口一条日志都没有。现在特权写入口 (能力的最低角色是超级管理员、方法不是 GET) 必须在
// kunRoute 的 audit 字段表态: 记在哪些动作名下, 或写明不留痕的理由 (清单快照里看得到)。
// 声明不是自证, 与该 route 文件导入闭包里的 recordAdminAudit / recordSystemAudit 调用两边对账:
// 声明了的动作闭包里要写得到 (删掉那次调用、或照抄别的入口的声明却没接上写入, 变红);
// 闭包里写得到的动作这个文件要声明 (清单快照因此是「每个入口会记下什么」的全表, 某个公共模块
// 把审计写者拖进一大片入口的闭包时也会变红)。
// 闭包按文件算 (同一个文件的各方法共用一个闭包), 所以同文件各方法声明的动作不许重复:
// 新增的方法照抄兄弟方法的声明过不了
const AUDIT_ENTRY_CALLS = new Set(['recordAdminAudit', 'recordSystemAudit'])

const resolveImport = (specifier: string, fromFile: string) => {
  const base = specifier.startsWith('~/')
    ? join(repoRoot, specifier.slice(2))
    : specifier.startsWith('.')
      ? resolve(dirname(join(repoRoot, fromFile)), specifier)
      : null
  if (!base) {
    return null
  }
  for (const candidate of [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx')
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return relative(repoRoot, candidate)
    }
  }
  return null
}

// 整句 import type / export type 与成员全带 type 的写法会被编译器擦除, 不产生运行时依赖
const isErasedImport = (statement: ts.ImportDeclaration) => {
  const clause = statement.importClause
  if (!clause) {
    return false
  }
  if (clause.isTypeOnly) {
    return true
  }
  const bindings = clause.namedBindings
  return (
    !clause.name &&
    !!bindings &&
    ts.isNamedImports(bindings) &&
    bindings.elements.length > 0 &&
    bindings.elements.every((element) => element.isTypeOnly)
  )
}

interface AuditModule {
  imports: string[]
  // recordAdminAudit / recordSystemAudit 调用上 action 的字面量 (三元的两支都算)
  actions: string[]
  // 同上, 只算 recordSystemAudit 的
  systemActions: string[]
  // action 里读不出字面量的调用 (变量、函数调用): 对账做不了, 一律判错
  opaque: string[]
}

const auditModules = new Map<string, AuditModule>()

const readAuditModule = (file: string): AuditModule => {
  const cached = auditModules.get(file)
  if (cached) {
    return cached
  }
  const source = ts.createSourceFile(
    file,
    readFileSync(join(repoRoot, file), 'utf-8'),
    ts.ScriptTarget.Latest,
    true
  )
  const scanned: AuditModule = {
    imports: [],
    actions: [],
    systemActions: [],
    opaque: []
  }
  const addImport = (node: ts.Expression | undefined) => {
    if (node && ts.isStringLiteralLike(node)) {
      const resolved = resolveImport(node.text, file)
      // 生成的 Prisma client 不会调审计入口, 体积又大, 不往里走
      if (resolved && !resolved.startsWith('prisma/generated/')) {
        scanned.imports.push(resolved)
      }
    }
  }
  // action 的取值: 字面量, 或两支都读得出字面量的三元 (条件里的字符串不算)
  const actionLiterals = (node: ts.Expression): string[] => {
    if (ts.isStringLiteralLike(node)) {
      return [node.text]
    }
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) {
      return actionLiterals(node.expression)
    }
    if (ts.isConditionalExpression(node)) {
      const branches = [node.whenTrue, node.whenFalse].map(actionLiterals)
      return branches.every((branch) => branch.length) ? branches.flat() : []
    }
    return []
  }
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && !isErasedImport(node)) {
      addImport(node.moduleSpecifier)
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      addImport(node.moduleSpecifier)
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        addImport(node.arguments[0])
      }
      // 直接按名字调, 或经命名空间 (audit.recordAdminAudit)
      const callee = ts.isIdentifier(node.expression)
        ? node.expression.text
        : ts.isPropertyAccessExpression(node.expression)
          ? node.expression.name.text
          : ''
      if (AUDIT_ENTRY_CALLS.has(callee)) {
        const entry = node.arguments[2]
        const action =
          entry && ts.isObjectLiteralExpression(entry)
            ? entry.properties.find(
                (property): property is ts.PropertyAssignment =>
                  ts.isPropertyAssignment(property) &&
                  ts.isIdentifier(property.name) &&
                  property.name.text === 'action'
              )
            : undefined
        const literals = action ? actionLiterals(action.initializer) : []
        if (literals.length) {
          scanned.actions.push(...literals)
          if (callee === 'recordSystemAudit') {
            scanned.systemActions.push(...literals)
          }
        } else {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart())
          scanned.opaque.push(`${file}:${line + 1}`)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  auditModules.set(file, scanned)
  return scanned
}

const auditActionsReachableFrom = (entry: string) => {
  const seen = new Set([entry])
  const queue = [entry]
  const actions = new Set<string>()
  while (queue.length) {
    const scanned = readAuditModule(queue.pop()!)
    scanned.actions.forEach((action) => actions.add(action))
    for (const imported of scanned.imports) {
      if (!seen.has(imported)) {
        seen.add(imported)
        queue.push(imported)
      }
    }
  }
  return actions
}

// 没有入口的写者 (只经 recordSystemAudit 写): 动作不由任何 route 声明
const SYSTEM_AUDIT_ACTIONS: Partial<Record<AdminAuditAction, string>> = {
  'mail_campaign.finish':
    'cron 进程推进群发任务到发完时收尾 (server/mail/campaign.ts), 没有请求'
}

const isPrivilegedWrite = (decl: RouteDecl) =>
  decl.exportName !== 'GET' &&
  decl.capability !== null &&
  KUN_CAPABILITY[decl.capability as keyof typeof KUN_CAPABILITY] ===
    KUN_ROLE.SUPER_ADMIN

describe('管理审计覆盖', () => {
  const declaring = decls.filter((decl) => decl.audit !== null)
  const actionsOf = (decl: RouteDecl) =>
    decl.audit && 'actions' in decl.audit ? decl.audit.actions : []

  it('读到了特权写入口', () => {
    expect(decls.filter(isPrivilegedWrite).length).toBeGreaterThanOrEqual(30)
  })

  it('每个特权写入口都声明了审计动作或不留痕的理由', () => {
    const silent = decls
      .filter((decl) => isPrivilegedWrite(decl) && decl.audit === null)
      .map(keyOf)
    expect(silent).toEqual([])
  })

  it('声明是字面量: 动作非空且都登记过, 豁免带理由; GET 不声明', () => {
    for (const decl of declaring) {
      expect(decl.exportName, keyOf(decl)).not.toBe('GET')
      if (decl.audit && 'exempt' in decl.audit) {
        expect(decl.audit.exempt, keyOf(decl)).not.toBe('<非字面量>')
        expect(decl.audit.exempt.trim().length, keyOf(decl)).toBeGreaterThan(5)
      } else {
        expect(actionsOf(decl).length, keyOf(decl)).toBeGreaterThan(0)
        for (const action of actionsOf(decl)) {
          expect(Object.keys(ADMIN_AUDIT_ACTIONS), keyOf(decl)).toContain(
            action
          )
        }
      }
    }
  })

  it('声明的动作都出现在该入口导入闭包里的写入调用上', () => {
    const unbacked = declaring.flatMap((decl) => {
      const reachable = auditActionsReachableFrom(decl.file)
      return actionsOf(decl)
        .filter((action) => !reachable.has(action))
        .map((action) => `${keyOf(decl)}: ${action}`)
    })
    expect(unbacked).toEqual([])
  })

  // 闭包按文件算: 同文件的方法共用一个闭包, 只有动作名各不相同, 「声明的动作写得到」才落到方法上
  it('同一个 route 文件里各方法声明的动作互不重复', () => {
    const repeated = [...new Set(declaring.map((decl) => decl.file))].flatMap(
      (file) => {
        const actions = declaring
          .filter((decl) => decl.file === file)
          .flatMap(actionsOf)
        return actions
          .filter((action, index) => actions.indexOf(action) !== index)
          .map((action) => `${file}: ${action}`)
      }
    )
    expect(repeated).toEqual([])
  })

  it('入口导入闭包里写得到的动作都在该文件的声明里', () => {
    const undeclared = files.flatMap((file) => {
      const declared = new Set(
        decls.filter((decl) => decl.file === file).flatMap(actionsOf)
      )
      return [...auditActionsReachableFrom(file)]
        .filter(
          (action) => !declared.has(action) && !(action in SYSTEM_AUDIT_ACTIONS)
        )
        .map((action) => `${file}: ${action}`)
    })
    expect(undeclared).toEqual([])
  })

  // 闭包之外的写者 (cron 任务、脚本) 也扫到: 范围与 kun/inv-audit-01 的 files 相同
  const scanEverything = () => {
    for (const file of globSync(
      [
        'app/**/*.{ts,tsx}',
        'server/**/*.ts',
        'lib/**/*.ts',
        'utils/**/*.ts',
        'scripts/**/*.ts'
      ],
      { cwd: repoRoot }
    )) {
      if (!file.includes('__tests__')) {
        readAuditModule(file)
      }
    }
    return [...auditModules.values()]
  }

  it('写入调用的 action 都读得出字面量', () => {
    expect(scanEverything().flatMap((scanned) => scanned.opaque)).toEqual([])
  })

  it('登记的每个动作都归某个入口声明, 或登记为没有入口的写者', () => {
    const declared = new Set(declaring.flatMap(actionsOf))
    const unclaimed = Object.keys(ADMIN_AUDIT_ACTIONS).filter(
      (action) => !declared.has(action) && !(action in SYSTEM_AUDIT_ACTIONS)
    )
    expect(unclaimed).toEqual([])
    for (const action of Object.keys(SYSTEM_AUDIT_ACTIONS)) {
      expect(declared.has(action), `${action} 已有入口声明`).toBe(false)
    }
  })

  // 系统写者不记名称快照、挂在别的账号名下: 只许用登记过的系统动作, 反过来系统动作也只经它写
  it('recordSystemAudit 只写登记过的系统动作, 每个系统动作都有它的调用', () => {
    const scanned = scanEverything()
    const system = new Set(scanned.flatMap((item) => item.systemActions))
    expect([...system].sort()).toEqual(Object.keys(SYSTEM_AUDIT_ACTIONS).sort())
    const viaSession = scanned.flatMap((item) => {
      const rest = [...item.actions]
      for (const action of item.systemActions) {
        rest.splice(rest.indexOf(action), 1)
      }
      return rest
    })
    expect(
      viaSession.filter((action) => action in SYSTEM_AUDIT_ACTIONS)
    ).toEqual([])
  })
})
