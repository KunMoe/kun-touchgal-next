// 跨文件承重不变量的注册表 (T40): 一条不变量一个规则 id。
//
// 为什么不写成 eslint.config.mjs 里的核心 no-restricted-imports / no-restricted-syntax:
// flat config 合并 rules 时, 后出现的同名规则只要带选项就整体替换前者。任何一个后来的
// 配置块再用一次这两条核心规则, 之前登记的禁令就在它的作用域内静默失效, CI 照样全绿。
// 每条不变量各占一个 kun/inv-* id 之后, 新规则只能新增 id, 覆盖不到别人。
//
// 登记门槛: 必须有能报错的 bad 样例 (lint/__tests__/kunInvariants.test.ts 逐条执行)。
// 这里只收由机器执行的代码约束, 不收生产状态和审查流程。

/**
 * @typedef {{
 *   id: `inv-${string}`,
 *   aliases?: string[],
 *   statement: string,
 *   reason: string,
 *   removeWhen: string,
 *   files?: string[],
 *   ignores?: string[],
 *   enforce:
 *     | { kind: 'import', sources: (string | RegExp)[], importNames?: string[], allowTypeImports?: boolean }
 *     | { kind: 'syntax', selectors: string[], strings?: RegExp[] },
 *   examples: { file: string, bad: string[], good: string[] }
 * }} KunInvariant
 */
// syntax 类的 strings: 字符串字面量与模板字符串命中任一正则即报。模板字符串按「各段文本用占位符
// $1 接起来」的整串匹配, 一句 SQL 被插值切成几段时关键字与列名仍在同一串里; 选择器只能逐段匹配

// inv-search-03 / 04 的成员名。Index 自己的 update / delete (改主键、删索引) 与 Prisma delegate
// 的方法同名, 按名字认不出来, 不在表里
const MEILI_DOCUMENT_WRITE =
  '/^(addDocuments|addDocumentsFromString|addDocumentsInBatches|updateDocuments|updateDocumentsByFunction|updateDocumentsFromString|updateDocumentsInBatches|deleteDocument|deleteDocuments|deleteAllDocuments)$/'
const MEILI_INDEX_ADMIN =
  '/^(createIndex|updateIndex|deleteIndex|deleteIndexIfExists|swapIndexes|(update|reset)(Settings|DisplayedAttributes|DistinctAttribute|Embedders|Faceting|FacetSearch|FilterableAttributes|LocalizedAttributes|NonSeparatorTokens|Pagination|PrefixSearch|ProximityPrecision|RankingRules|SearchableAttributes|SearchCutoffMs|SeparatorTokens|SortableAttributes|StopWords|Synonyms|TypoTolerance|Dictionary|ForeignKeys))$/'

// inv-layer-01: 指向仓库根下 app/ 的说明符 (~/app/、./app/、../app/ …)。esquery 的正则字面量里
// 不能出现斜杠, 写成 \x2F
const APP_SOURCE = '/^(~\\x2F|\\.\\x2F|(\\.\\.\\x2F)+)app\\x2F/'

// inv-content-05/06 共用。三张内容表的 Prisma delegate 名, user 上的同名关系字段与 _count 计数也叫这个名字
const CONTENT_DELEGATE = '/^patch_(comment|rating|resource)$/'
const CONTENT_UPDATE_METHODS = 'update|updateMany|updateManyAndReturn|upsert'

// inv-richtext-02: 能拿到 createRoot / hydrateRoot 的入口。react-dom/profiling 导出同样两个函数,
// next/dist/compiled 是 Next 给 react-dom 起的别名目标。分隔符写成 . 是为了不在选择器里转义斜杠
const REACT_ROOT_SOURCE =
  '/^(next.dist.compiled.)?react-dom.(client|profiling)(\\.js)?$/'

// inv-ui-01: react-aria 家族的说明符。单包三件连同子路径 (react-aria/i18n、react-aria/private/…),
// 拆包按作用域整个认 (@react-aria/live-announcer、@react-types/shared …)
const REACT_ARIA_SOURCE =
  '/^((react-aria|react-aria-components|react-stately)(\\x2F|$)|@react-(aria|stately|types)\\x2F)/'
// 键名按标识符或字符串字面量认 (prettier 会去掉多余的引号, 带引号的键只在 prettier-ignore 下出现);
// 用在不拦计算键的位置时, 连模板字符串计算键 ([`patch_comment`]) 一起认
const keyIs = (re) => `:matches([key.name=${re}], [key.value=${re}])`
const keyOrTemplateIs = (re) =>
  `:matches([key.name=${re}], [key.value=${re}], [key.quasis.0.value.cooked=${re}])`

// delegate 一旦离开 `<obj>.<delegate>.<method>(...)` 的形状 (解构、别名、计算属性访问、当参数传走、
// 把方法取下来另调), 调用点上就没有方法名, 按方法名写的选择器看不到。所以直接报引用本身, 读也算。
// 只放行几种父节点: 被调用的非计算成员; methods 以外的非计算成员 (findMany、count …, 取值不调用也行);
// for…of 的右侧 (delegate 不可迭代, 只可能是 user.patch_resource 这类已加载的关系数组)。
// _count.patch_resource 与从 _count 里解构出来的都是关系计数, 不是 delegate
const detachedContentDelegate = (methods) => [
  `MemberExpression[computed=true]:matches([property.value=${CONTENT_DELEGATE}], [property.quasis.0.value.cooked=${CONTENT_DELEGATE}])`,
  `ObjectPattern > Property${keyOrTemplateIs(CONTENT_DELEGATE)}:not(VariableDeclarator:matches([init.property.name='_count'], [init.name='_count']) > ObjectPattern > Property, Property[key.name='_count'] > ObjectPattern > Property)`,
  `MemberExpression[computed=false][property.name=${CONTENT_DELEGATE}]:not([object.property.name='_count'], [object.name='_count'], ForOfStatement > MemberExpression.right, CallExpression > MemberExpression.callee[computed=false] > MemberExpression.object, MemberExpression[computed=false][property.name!=/^(${methods})$/] > MemberExpression.object)`
]

// raw SQL 里的三张内容表: 可带 schema 前缀与双引号; 表名后不得紧挨标识符字符, 不误伤
// patch_rating_stat、patch_resource_link 这类同前缀的表
const CONTENT_TABLE = String.raw`(?:"?\w+"?\.)?"?patch_(?:comment|rating|resource)\b"?`
// SET 列表到 WHERE / RETURNING 为止: 只在条件或返回列里出现的 status 不算写。单引号字符串整段跳过, 且引号
// 只能这样成对消耗: SET note = 'where' 不会提前截断, 也拼不出跨过 WHERE 的假配对 ('a' WHERE b = 'c')
const SET_STATUS = String.raw`SET\b(?:'[^']*'|(?!\b(?:WHERE|RETURNING)\b)[^'])*?\bstatus\b`

// 行内对象字面量; 外面包一层 TS 的 as / satisfies 也算 (只有类型, 运行时就是这个字面量), 包着别的表达式不算
const NOT_INLINE_VALUE =
  ":not([value.type='ObjectExpression'], [value.type=/^TS(As|Satisfies)Expression$/][value.expression.type='ObjectExpression'])"
const inlineObjectOf = (slot) =>
  `:matches(${slot} > ObjectExpression, ${slot} > :matches(TSAsExpression, TSSatisfiesExpression) > ObjectExpression)`

// update* 的写入体在 data, upsert 的在 update。upsert 的 create 与 create() 一样是插入时的初始状态
// (评论、评价、资源的创建入口都在 server/content 之外写初始 status), 不归本条管
const CONTENT_UPDATE = `CallExpression[callee.property.name=/^(${CONTENT_UPDATE_METHODS})$/][callee.object.property.name=${CONTENT_DELEGATE}]`
const PAYLOAD_KEY = keyIs('/^(data|update)$/')
const STATUS_KEY = keyIs('/^status$/')
const PAYLOAD_SLOT = `${CONTENT_UPDATE} > ObjectExpression > Property${PAYLOAD_KEY}`
const PAYLOAD = inlineObjectOf(PAYLOAD_SLOT)
// 写入体里这些键下面是过滤条件 (where、deleteMany 的参数) 或只能插入的写入体 (create、createMany),
// 其中的 status 与关系字段都不是对已有行的修改。只认 scope 以内的这些键
const outsideFilterOrInsert = (scope) =>
  `:not(${scope} Property${keyIs('/^(where|deleteMany|create|createMany)$/')} *)`

// 嵌套写: 任意 delegate 的 update / upsert 写入体里, 指向三张内容表的关系字段 (由 prisma/schema 推出,
// 这些字段名在 schema 里没有指向别的表的同名字段)。下挂 delete / deleteMany 是物理删除 (05),
// 下挂 update / updateMany / upsert 能改 status (06)。create 不收: 插入的写入体只接受 create / connect 类操作。
// 关系字段出现在非内容表的写入体里时没有别的检查拦计算键, 所以连模板字符串键也认
// lint/__tests__ 按 prisma/schema 核对这份清单: 新增或改名的关系字段会让测试变红
export const CONTENT_RELATION_FIELDS = [
  'comment',
  'parent',
  'patch_comment',
  'patch_rating',
  'patch_resource',
  'rating',
  'reply',
  'resource'
]
const CONTENT_RELATION = `/^(${CONTENT_RELATION_FIELDS.join('|')})$/`
const WRITE_ROOT = `CallExpression[callee.property.name=/^(update|upsert)$/] > ObjectExpression > Property${PAYLOAD_KEY}`
const RELATION_WRITE = `${WRITE_ROOT} Property${keyOrTemplateIs(CONTENT_RELATION)}${outsideFilterOrInsert(WRITE_ROOT)}`
// 关系字段的值必须是行内对象字面量且操作名字面可见, 否则藏得住 deleteMany / updateMany
const hiddenRelationWrite = [
  `${RELATION_WRITE}:not([value.type='ObjectExpression'])`,
  `${RELATION_WRITE} > ObjectExpression > :matches(SpreadElement, Property[computed=true])`
]
const NESTED_UPDATE = `${RELATION_WRITE} > ObjectExpression > Property${keyIs('/^(update|updateMany|upsert)$/')}`

// inv-authz-01/03 共用。角色值: 名为 role / userRole / currentUserRole 的裸标识符, 或属性名是这三个之一的成员访问
// (含可选链 r.user?.role、a?.b.role 与字符串键 x['role'])
const ROLE_NAME = '/^(role|userRole|currentUserRole)$/'
const ROLE_VALUE = `:matches(Identifier[name=${ROLE_NAME}], MemberExpression[computed=false][property.name=${ROLE_NAME}], MemberExpression[computed=true][property.value=${ROLE_NAME}], ChainExpression[expression.computed=false][expression.property.name=${ROLE_NAME}])`
// 外面包一层非空断言或 as / satisfies 也算 (只有类型, 运行时就是这个角色值)
const ROLE_WRAPPER =
  ':matches(TSNonNullExpression, TSAsExpression, TSSatisfiesExpression)'
// 角色常量: 数字字面量, 或 KUN_ROLE.<X> / KUN_ROLE['X']
const roleConstantAt = (side) =>
  `:matches([${side}.type='Literal'][${side}.value=type(number)], [${side}.type='MemberExpression'][${side}.object.name='KUN_ROLE'])`
const ROLE_COMPARE = 'BinaryExpression[operator=/^([<>]=?|[!=]==?)$/]'
// 报角色值那一侧; 另一侧是常量。两种操作数顺序各一条, 再各配一条带包装的
const roleComparedToConstant = () =>
  ['left', 'right'].flatMap((side) => {
    const other = side === 'left' ? 'right' : 'left'
    const compare = `${ROLE_COMPARE}${roleConstantAt(other)}`
    return [
      `${compare} > ${ROLE_VALUE}.${side}`,
      `${compare} > ${ROLE_WRAPPER}.${side} > ${ROLE_VALUE}.expression`
    ]
  })

// 对象字面量里写 role 键: 标识符键 (含简写 { ...actor, role }) 或字符串键; 不认 [role] 这种以变量为键的计算键
const ROLE_KEY =
  ":matches([computed=false][key.name='role'], [key.value='role'])"

// inv-auth-04。user 表上的凭据与权限列: 写它们要与安全戳在同一条语句里 (securityEvents.ts)
const CREDENTIAL_COLUMNS =
  'password|email|enable_2fa|two_factor_secret|two_factor_backup|role|status|security_stamp'
const USER_UPDATE = `CallExpression[callee.property.name=/^(update|updateMany|updateManyAndReturn|upsert)$/][callee.object.property.name='user']`
const USER_PAYLOAD = inlineObjectOf(
  `${USER_UPDATE} > ObjectExpression > Property${keyIs('/^(data|update)$/')}`
)

// inv-route-01。Route Handler 的导出名 (Next 认的 HTTP 方法) 与入口构造器
const HTTP_METHOD = '/^(GET|HEAD|POST|PUT|DELETE|PATCH|OPTIONS)$/'
const KUN_ROUTE_CALL =
  "CallExpression[callee.type='MemberExpression'][callee.object.name='kunRoute']"
const ROUTE_EXPORT = `ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[id.name=${HTTP_METHOD}]`
// inv-outbound-01。带 'use client' 指令的文件在浏览器里跑; 只看其余文件 (Server Component、路由、服务)
const SERVER_PROGRAM =
  "Program:not(:has(> ExpressionStatement[directive='use client']))"
const GLOBAL_OBJECT = '/^(globalThis|global|self)$/'

// inv-fetch-01。客户端 API 适配器 (utils/kunFetch.ts) 的五个导出
const KUN_FETCH_CALL =
  'CallExpression[callee.name=/^kunFetch(Get|Post|Put|Delete|FormData)$/]'
const HTTP_METHODS = [
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'DELETE',
  'PATCH',
  'OPTIONS'
]

// inv-cache-01。资源族的三个失效 helper; 这些名字在仓库里只指这三个函数
const RESOURCE_CACHE_HELPER =
  '/^(invalidatePatchResourceDetailCache|invalidateResourceListCache|invalidateUserPendingResourceCache)$/'

// inv-identity-02。user 表按 where 定位行的调用: 读查询, 以及按唯一键定位一行的 update / upsert /
// delete (where: { email } 就是一次大小写敏感的 findUnique)。updateMany / deleteMany 不收: 它们的
// where 是写入的前置条件 (改邮箱以旧邮箱为条件的 CAS), 不是找人
const USER_LOCATE = `CallExpression[callee.property.name=/^(findFirst|findFirstOrThrow|findUnique|findUniqueOrThrow|findMany|count|aggregate|groupBy|update|upsert|delete)$/][callee.object.property.name='user']`
const USER_WHERE = `${USER_LOCATE} > ObjectExpression > Property${keyIs('/^where$/')} > ObjectExpression`
// where 顶层的 name / email, 以及 AND / OR / NOT 里任意深度的; 关系过滤 (patch: { some: { name } })
// 里的 name 是别的表的列, 不算
const USER_WHERE_IDENTIFIERS = [
  `${USER_WHERE} > Property${keyIs('/^(name|email)$/')}`,
  `${USER_WHERE} > Property${keyIs('/^(AND|OR|NOT)$/')} Property${keyIs('/^(name|email)$/')}`
]

// inv-list-01。服务端实体上会被复制进叶子组件 useState 的点赞字段
const USE_STATE_CALL =
  "CallExpression:matches([callee.name='useState'], [callee.property.name='useState'])"
const LIKE_FIELD = '/^(isLike|likeCount)$/'

// inv-value-01: 成员访问的对象是 <任意命名空间>.coerce (计算键也算), 或从 zod 具名导入 / 解构出的 coerce
const COERCE_OBJECT =
  "[object.type='Identifier'][object.name='coerce'], [object.type='MemberExpression'][object.computed=false][object.property.name='coerce'], [object.type='MemberExpression'][object.property.value='coerce']"
const COERCE_INIT =
  "[init.type='MemberExpression'][init.computed=false][init.property.name='coerce'], [init.type='MemberExpression'][init.property.value='coerce']"

// inv-points-01。任意 delegate 的写入调用, 写入体在 data (update* / create*) 或 upsert 的 update / create;
// 写入体里任意深度 (嵌套写) 的 moemoepoint 键都算, 嵌套写自己的 where 里的不算
const POINT_WRITE_CALL =
  'CallExpression[callee.property.name=/^(update|updateMany|updateManyAndReturn|upsert|create|createMany|createManyAndReturn)$/]'
const POINT_PAYLOAD = `${POINT_WRITE_CALL} > ObjectExpression > Property${keyIs('/^(data|update|create)$/')}`
const POINT_KEY = `Property${keyOrTemplateIs("'moemoepoint'")}`
// raw SQL: SET 列表到 WHERE / RETURNING 为止 (写法同 SET_STATUS), 以及 INSERT 的列清单
const SET_POINTS = String.raw`SET\b(?:'[^']*'|(?!\b(?:WHERE|RETURNING)\b)[^'])*?\bmoemoepoint\b`
const INSERT_POINTS = String.raw`\bINSERT\s+INTO\s+[\w".]+\s*\([^)]*\bmoemoepoint\b`

// 按表归属的写者 (inv-audit-01 的 admin_log、inv-points-02 的 point_ledger)。表的 delegate 一旦
// 不是「后面跟着读方法的非计算成员」就报: 写方法的调用 (含换行写的 prisma.admin_log⏎.create)、
// 取引用、解构、计算属性访问都在内。_count.<表> 与 for…of 的右侧是关系计数 / 已加载的关系数组,
// 不是 delegate (同 detachedContentDelegate)。嵌套写: user 上的反向关系与表同名, 经
// user.update({ data: { <表>: { create … } } }) 同样写得进这张表 (关系字段与表同名由
// lint/__tests__ 按 prisma/schema 核对)。raw SQL 只认写语句; 表名后不得紧挨标识符字符,
// point_ledger_user_id_id_idx 这类同前缀的名字不算
const OWNED_TABLE_READ_METHODS =
  'findMany|findFirst|findFirstOrThrow|findUnique|findUniqueOrThrow|count|aggregate|groupBy'
const OWNED_TABLE_NESTED_WRITES =
  'create|createMany|connectOrCreate|connect|set|disconnect|delete|deleteMany|update|updateMany|upsert'
const ownedTableDelegateUse = (table) => [
  `MemberExpression[computed=false][property.name='${table}']:not([object.property.name='_count'], [object.name='_count'], ForOfStatement > MemberExpression.right, MemberExpression[computed=false][property.name=/^(${OWNED_TABLE_READ_METHODS})$/] > MemberExpression.object)`,
  `MemberExpression[computed=true]:matches([property.value='${table}'], [property.quasis.0.value.cooked='${table}'])`,
  `ObjectPattern > Property${keyOrTemplateIs(`'${table}'`)}:not(VariableDeclarator:matches([init.property.name='_count'], [init.name='_count']) > ObjectPattern > Property, Property[key.name='_count'] > ObjectPattern > Property)`,
  `Property${keyOrTemplateIs(`'${table}'`)} > ObjectExpression > Property${keyIs(`/^(${OWNED_TABLE_NESTED_WRITES})$/`)}`
]
const ownedTableRawWrite = (table) =>
  new RegExp(
    String.raw`\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|MERGE\s+INTO)\s+(?:ONLY\s+)?(?:"?\w+"?\.)?"?${table}\b`,
    'i'
  )

// inv-audit-01。写入口的调用: 直接按名字调, 或经命名空间 (audit.recordAdminAudit)
const AUDIT_ENTRY_NAME = '/^record(Admin|System)Audit$/'
const AUDIT_ENTRY_CALL = `CallExpression:matches([callee.name=${AUDIT_ENTRY_NAME}], [callee.property.name=${AUDIT_ENTRY_NAME}])`
// 失败只被记一行日志的位置: kunTx 的提交后 / 回滚后回调 (server/db/tx.ts 的 settle)、next 的 after()
const AUDIT_DEFERRED = `CallExpression:matches([callee.property.name=/^(afterCommit|onRollback)$/], [callee.name='after'])`

// inv-page-01。分页原语的调用: 直接按名字调, 或经命名空间 (page.kunPageSlice)
const PAGE_SLICE_NAME = '/^kun(Page|Offset)Slice$/'
const PAGE_SLICE_CALL = `CallExpression:matches([callee.name=${PAGE_SLICE_NAME}], [callee.property.name=${PAGE_SLICE_NAME}])`

// inv-body-01。Request 上会把整段请求体收进内存的成员; 按变量名认 req / request (仓库里
// Request 参数只有这两种写法), 外面包一层 as / 非空断言也算, 以及 kunRoute 上下文里的 ctx.req
const BODY_READER = '/^(req|request)$/'
const BODY_MEMBERS = '/^(body|json|formData|arrayBuffer|text|blob)$/'
const BODY_OWNER = `:matches([object.name=${BODY_READER}], [object.type=/^TS(As|NonNull)Expression$/][object.expression.name=${BODY_READER}], [object.type='MemberExpression'][object.computed=false][object.property.name='req'])`

// inv-form-02。按键名字面量: 字符串或不带插值的模板字符串
const ENTER_LITERAL =
  ":matches(Literal[value='Enter'], TemplateLiteral[quasis.length=1][quasis.0.value.cooked='Enter'])"

// inv-motion-01。滚动方式字面量: 字符串或不带插值的模板字符串
const SMOOTH_LITERAL =
  ":matches(Literal[value='smooth'], TemplateLiteral[quasis.length=1][quasis.0.value.cooked='smooth'])"

// inv-db-01。Prisma 的大小写不敏感匹配选项: 字符串、无插值模板串、Prisma.QueryMode.insensitive,
// 以及外层包了一层 as / satisfies / 类型断言的写法
const insensitiveModeAt = (slot) =>
  `:matches([${slot}.type='Literal'][${slot}.value='insensitive'], [${slot}.type='TemplateLiteral'][${slot}.quasis.length=1][${slot}.quasis.0.value.cooked='insensitive'], [${slot}.type='MemberExpression'][${slot}.computed=false][${slot}.property.name='insensitive'], [${slot}.type='MemberExpression'][${slot}.computed=true][${slot}.property.value='insensitive'])`
const INSENSITIVE_MODE_PROP = `Property${keyOrTemplateIs("'mode'")}:matches(${insensitiveModeAt('value')}, [value.type=/^(TSAsExpression|TSSatisfiesExpression|TSTypeAssertion)$/]${insensitiveModeAt('value.expression')})`

/** @type {KunInvariant[]} */
export const KUN_INVARIANTS = [
  {
    id: 'inv-bundle-01',
    aliases: ['C9'],
    statement: "zod 必须用命名空间导入: import * as z from 'zod'",
    reason:
      'zod 根入口的 z 是整个命名空间再导出, Turbopack 无法按成员裁剪, 具名/默认导入会打进全量 zod (含 62 个语言包, 约 90KB gz); 命名空间导入实测 32KB',
    removeWhen: 'bundler 能按成员裁剪 zod 根入口的 z 再导出',
    // 用选择器而不是 import 类的 importNames: 后者会连 import * as z 一起拦
    enforce: {
      kind: 'syntax',
      selectors: [
        "ImportDeclaration[source.value='zod'][importKind!='type'] > :matches(ImportSpecifier[imported.name='z'][importKind!='type'], ImportDefaultSpecifier)"
      ]
    },
    examples: {
      file: 'validations/kunInvariantExample.ts',
      bad: ["import { z } from 'zod'", "import z from 'zod'"],
      good: ["import * as z from 'zod'", "import type { z } from 'zod'"]
    }
  },
  {
    id: 'inv-bundle-02',
    aliases: ['C19'],
    statement: "只许从 '@bprogress/next/app' 子路径导入, 不得导入根入口",
    reason:
      '根入口顶层 import next/router 并给 PagesProgress 赋 displayName, 补 sideEffects:false 也裁不掉, 整套 Pages Router (46 模块, 约 23KB gz) 会进全站 layout 块; 子路径的前 273 行与根入口逐字相同, useRouter 是同一个函数',
    removeWhen: '@bprogress/next 根入口不再顶层引用 next/router',
    enforce: { kind: 'import', sources: ['@bprogress/next'] },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: ["import { useRouter } from '@bprogress/next'"],
      good: ["import { useRouter } from '@bprogress/next/app'"]
    }
  },
  {
    id: 'inv-store-01',
    statement:
      'zustand 的 use*Store() 必须带 selector, 且不能是返回整个 state 的恒等 selector',
    reason:
      '不带 selector 或写成 (state) => state 都会订阅整个 store, 任一字段变化都让调用组件重渲染',
    removeWhen: '全仓不再使用 zustand',
    enforce: {
      kind: 'syntax',
      selectors: [
        'CallExpression[callee.name=/^use[A-Z]\\w*Store$/][arguments.length=0]',
        // 函数体是裸标识符的箭头函数: 要么原样返回参数, 要么返回与 store 无关的外部变量
        "CallExpression[callee.name=/^use[A-Z]\\w*Store$/] > ArrowFunctionExpression[body.type='Identifier']"
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        'const state = useUserStore()',
        'const state = useUserStore((state) => state)'
      ],
      good: [
        'const uid = useUserStore((state) => state.user.uid)',
        'const [uid, name] = useUserStore(useShallow((state) => [state.user.uid, state.user.name]))'
      ]
    }
  },
  {
    id: 'inv-content-01',
    statement:
      'html-to-text 只许在 server/content/text.ts 里导入, 其余一律用 kunHtmlToText',
    reason:
      '各处自配 convert 选项会让同一段 HTML 得到不同的文本 (描述与 og 曾因此不一致); 对 markdown 原文跑 HTML 转换器还会把 <…> 当标签吞掉',
    removeWhen: '全仓不再需要 HTML → 纯文本投影',
    ignores: ['server/content/text.ts'],
    enforce: { kind: 'import', sources: ['html-to-text'] },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: ["import { convert } from 'html-to-text'"],
      good: ["import { kunHtmlToText } from '~/server/content/text'"]
    }
  },
  {
    id: 'inv-content-02',
    statement:
      '服务端与 metadata 不得用 markdownToText 取文本, 改从已净化 HTML 经 kunHtmlToText 派生',
    reason:
      'markdownToText 是按正则近似的客户端工具, 不认识指令与内嵌 HTML, 输出与读者实际看到的渲染结果不一致',
    removeWhen: 'utils/markdownToText 被删除',
    files: ['app/api/**', 'server/**', 'app/**/metadata.ts'],
    enforce: {
      kind: 'import',
      sources: [/(^|\/)utils\/markdownToText(\.tsx?)?$/]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { markdownToText } from '~/utils/markdownToText'",
        "import { markdownToText } from '~/utils/markdownToText.tsx'"
      ],
      good: ["import { kunHtmlToText } from '~/server/content/text'"]
    }
  },
  {
    id: 'inv-content-03',
    statement: '`as KunSafeHtml` 只许出现在登记的生产者文件里',
    reason:
      '品牌只存在于编译期, 随手断言等于把没渲染过的字符串放行到 HTML 汇点与文本投影',
    removeWhen: 'KunSafeHtml 品牌被移除',
    // 生产者: 服务端 markdown 渲染的唯一入口、落库 HTML 读取器、编辑器预览器,
    // 以及 MDX 代码块的高亮 (sugar-high)
    ignores: [
      'server/render/renderKunMarkdown.ts',
      'server/patch/comment/html.ts',
      'utils/markdownPreview.ts',
      'lib/mdx/element/KunCode.tsx',
      // 测试只造夹具, 不产出给用户看的 HTML
      '**/__tests__/**'
    ],
    enforce: {
      kind: 'syntax',
      selectors: [
        "TSAsExpression > TSTypeReference[typeName.name='KunSafeHtml']",
        "TSTypeAssertion > TSTypeReference[typeName.name='KunSafeHtml']"
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "export const html = '<p>x</p>' as KunSafeHtml",
        'export const cast = (raw: string) => raw as unknown as KunSafeHtml'
      ],
      good: [
        'export const size = (html: KunSafeHtml) => html.length',
        'export const load = async (): Promise<KunSafeHtml> => render()'
      ]
    }
  },
  {
    id: 'inv-content-04',
    statement: 'dangerouslySetInnerHTML 的值必须是 kunInnerHtml(...) 调用',
    reason:
      '__html 的类型在结构上什么都收; 只有 kunInnerHtml 的入参把来源收窄到 KunSafeHtml',
    removeWhen: '全仓不再使用 dangerouslySetInnerHTML',
    enforce: {
      kind: 'syntax',
      selectors: [
        "JSXAttribute[name.name='dangerouslySetInnerHTML'] > JSXExpressionContainer > :not(CallExpression[callee.name='kunInnerHtml'])"
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        'export const A = ({ html }: { html: string }) => <div dangerouslySetInnerHTML={{ __html: html }} />'
      ],
      good: [
        'export const A = ({ html }: { html: KunSafeHtml }) => <div dangerouslySetInnerHTML={kunInnerHtml(html)} />'
      ]
    }
  },
  {
    id: 'inv-content-05',
    statement:
      '评论、评价、资源三张内容表的物理删除只许出现在 server/content/** 的命令里',
    reason:
      '删除要在行锁下复检状态, 并按固定顺序清理通知、审核任务、申诉、孤儿举报与出箱; 入口各写一份时曾反复漏步 (举报与申诉删评论不清通知, 申诉驳回删资源不清评论派生物)',
    removeWhen: '三张内容表的删除改由数据库外键与触发器完整承载',
    files: ['app/**/*.ts', 'server/**/*.ts', 'migration/**/*.ts'],
    // 测试做不了生产写入, 却常要 mock / 断言这些方法 (vi.spyOn(prisma.patch_comment, …))
    ignores: ['server/content/**', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `CallExpression[callee.property.name=/^(delete|deleteMany)$/][callee.object.property.name=${CONTENT_DELEGATE}]`,
        ...detachedContentDelegate('delete|deleteMany'),
        `${RELATION_WRITE} > ObjectExpression > Property${keyIs('/^(delete|deleteMany)$/')}`,
        ...hiddenRelationWrite
      ],
      strings: [
        new RegExp(
          String.raw`\bDELETE\s+FROM\s+(?:ONLY\s+)?${CONTENT_TABLE}`,
          'i'
        ),
        // 表清单只由标识符、引号、点、逗号与空白组成
        new RegExp(String.raw`\bTRUNCATE\s[\w\s".,]*?${CONTENT_TABLE}`, 'i')
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const run = (tx: any) => tx.patch_comment.deleteMany({ where: { id: 1 } })',
        'export const run = (prisma: any) => prisma.patch_resource.delete({ where: { id: 1 } })',
        'export const run = (tx: any) => { const { patch_comment } = tx; return patch_comment.deleteMany({ where: { id: 1 } }) }',
        "export const run = (tx: any) => { const { ['patch_resource']: resources } = tx; return resources.deleteMany({ where: { id: 1 } }) }",
        'export const run = (tx: any) => { const { [`patch_comment`]: comments } = tx; return comments.deleteMany({ where: { id: 1 } }) }',
        'export const run = (tx: any) => { const comments = tx.patch_comment; return comments.delete({ where: { id: 1 } }) }',
        "export const run = (tx: any) => tx['patch_comment'].delete({ where: { id: 1 } })",
        'export const run = (tx: any) => tx[`patch_rating`].deleteMany({ where: { id: 1 } })',
        'export const run = (tx: any) => purgeAll(tx.patch_resource)',
        "export const run = (tx: any) => tx.patch_comment['delete']({ where: { id: 1 } })",
        'export const run = (tx: any) => { const remove = tx.patch_comment.delete; return remove({ where: { id: 1 } }) }',
        'export const run = (tx: any, id: number) => tx.$executeRaw`DELETE FROM patch_comment WHERE id = ${id}`',
        'export const run = (tx: any, id: number) => tx.$executeRawUnsafe(\'delete from only "public"."patch_resource" where id = $1\', id)',
        'export const run = (tx: any) => tx.$executeRaw`TRUNCATE patch_report, patch_rating`',
        'export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { deleteMany: {} } } })',
        'export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1 }, data: { reply: { deleteMany: {} } } })',
        'export const run = (tx: any) => tx.patch_report.update({ where: { id: 1 }, data: { comment: { delete: true } } })',
        'export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1 }, data: { parent: { delete: true } } })',
        'export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { patch_comment: { deleteMany: {} } } })',
        'export const steps = (tx: any) => ({ create: () => tx.patch.update({ where: { id: 1 }, data: { comment: { deleteMany: {} } } }) })',
        "export const run = (tx: any) => tx.user.upsert({ where: { id: 1 }, create: { name: 'x' }, update: { patch_rating: { deleteMany: { patch_id: 1 } } } })",
        'export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { resource: { update: { where: { id: 2 }, data: { comment: { deleteMany: {} } } } } } })',
        "export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { ['resource']: { deleteMany: {} } } })",
        'export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { [`rating`]: { deleteMany: {} } } })',
        "export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { 'deleteMany': {} } } })",
        'export const run = (tx: any, ops: any) => tx.patch.update({ where: { id: 1 }, data: { comment: ops } })',
        'export const run = (tx: any, ops: any) => tx.patch.update({ where: { id: 1 }, data: { rating: { ...ops } } })',
        'export const run = (tx: any, op: string) => tx.patch.update({ where: { id: 1 }, data: { rating: { [op]: {} } } })'
      ],
      good: [
        'export const run = (tx: any) => tx.patch_report.deleteMany({ where: { id: 1 } })',
        'export const run = (tx: any) => tx.patch_rating.findMany({ where: { id: 1 } })',
        'export const pick = (tx: any) => [tx.patch_comment.findMany, tx.patch_resource.count]',
        'export const count = (user: any, { _count }: any) => user._count.patch_resource + user.sender?._count.patch_comment + _count.patch_rating',
        'export const run = (tx: any) => { const { patch_report } = tx; return patch_report.deleteMany({ where: { id: 1 } }) }',
        'export const run = (tx: any, id: number) => tx.$queryRaw`SELECT id FROM patch_comment WHERE id = ${id} FOR UPDATE`',
        'export const run = (tx: any, id: number) => tx.$executeRaw`DELETE FROM patch_resource_link WHERE resource_id = ${id}`',
        "export const run = (tx: any, id: number) => tx.$executeRawUnsafe('DELETE FROM patch_rating_like WHERE patch_rating_id = $1', id)",
        "export const message = '正文过长, truncate 后再写回 patch_comment'",
        'export const run = (user: any, p: any) => { for (const r of user.patch_resource) r.id; const { patch_comment } = p._count; const { patch_rating } = _count; const { _count: { patch_resource } } = user; return patch_comment + patch_rating + patch_resource }',
        'export const run = (tx: any, links: any[]) => tx.patch_resource.update({ where: { id: 1 }, data: { links: { deleteMany: {}, create: links } } })',
        'export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { tag: { deleteMany: {} }, alias: { deleteMany: {} }, company: { deleteMany: {} } } })',
        'export const run = (tx: any) => tx.patch_report.update({ where: { id: 1 }, data: { comment: { disconnect: true }, rating: { connect: { id: 2 } } } })',
        'export const run = (tx: any, f: any) => tx.user.update({ where: { id: 1 }, data: { patch_resource_like: { deleteMany: { resource: f } } } })',
        'export const run = (tx: any, f: any, now: Date) => tx.user.update({ where: { id: 1 }, data: { patch_resource_like: { updateMany: { where: { resource: f }, data: { created: now } } } } })',
        "export const run = (tx: any, target: any) => tx.patch.update({ where: { id: 1 }, data: { report: { create: { content: 'x', comment: target } } } })",
        "export const run = (tx: any, ops: any) => tx.patch.create({ data: { name: 'x', comment: ops } })"
      ]
    }
  },
  {
    id: 'inv-content-06',
    statement:
      '评论、评价、资源三张内容表的 status 写入只许出现在 server/content/** 的命令里',
    reason:
      '状态迁移要先锁行、只对锁下实际迁移的行作废审核任务并重算聚合; 入口直接写 status 时出现过守卫读事务外快照、作废集合与迁移集合不一致',
    removeWhen: '内容状态不再由应用层写入',
    files: ['app/**/*.ts', 'server/**/*.ts', 'migration/**/*.ts'],
    // 测试做不了生产写入, 却常要 mock / 断言这些方法 (vi.spyOn(prisma.patch_comment, …))
    ignores: ['server/content/**', '**/__tests__/**'],
    // 写入体必须让 status 键字面可见: 实参与写入体都是行内对象字面量 (写入体可包一层 as / satisfies),
    // 不许计算键; 展开只许展开两支都是对象字面量的三元, 被展开的字面量里不再嵌套展开或计算键。
    // 嵌套的 update / updateMany / upsert 更严: 写入体里不许任何展开与计算键, 数组形式的每一项都得是字面量
    enforce: {
      kind: 'syntax',
      selectors: [
        `${PAYLOAD} Property${STATUS_KEY}${outsideFilterOrInsert(PAYLOAD)}`,
        `${CONTENT_UPDATE}:not([arguments.0.type='ObjectExpression'])`,
        `${CONTENT_UPDATE} > ObjectExpression > :matches(SpreadElement, Property[computed=true])`,
        `${PAYLOAD_SLOT}${NOT_INLINE_VALUE}`,
        `${PAYLOAD} > Property[computed=true]`,
        `${PAYLOAD} > SpreadElement:not([argument.type='ConditionalExpression'][argument.consequent.type='ObjectExpression'][argument.alternate.type='ObjectExpression'])`,
        `${PAYLOAD} > SpreadElement ObjectExpression > :matches(SpreadElement, Property[computed=true])`,
        ...detachedContentDelegate(CONTENT_UPDATE_METHODS),
        ...hiddenRelationWrite,
        `${NESTED_UPDATE}:not([value.type='ObjectExpression'], [value.type='ArrayExpression'])`,
        `${NESTED_UPDATE} > ArrayExpression > :not(ObjectExpression)`,
        `:matches(${NESTED_UPDATE} > ObjectExpression, ${NESTED_UPDATE} > ArrayExpression > ObjectExpression) > Property${PAYLOAD_KEY}${NOT_INLINE_VALUE}`,
        `${NESTED_UPDATE} Property${STATUS_KEY}${outsideFilterOrInsert(NESTED_UPDATE)}`,
        `${NESTED_UPDATE} ObjectExpression > :matches(SpreadElement, Property[computed=true])${outsideFilterOrInsert(NESTED_UPDATE)}`
      ],
      strings: [
        new RegExp(
          String.raw`\bUPDATE\s+(?:ONLY\s+)?${CONTENT_TABLE}(?:\s+(?:AS\s+)?\w+)?\s+${SET_STATUS}`,
          'i'
        ),
        new RegExp(
          String.raw`\bINSERT\s+INTO\s+${CONTENT_TABLE}[\s\S]*?\bDO\s+UPDATE\s+${SET_STATUS}`,
          'i'
        )
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const run = (tx: any) => tx.patch_rating.update({ where: { id: 1 }, data: { status: 2 } })',
        'export const run = (tx: any, intercept: boolean) => tx.patch_comment.updateMany({ where: { id: 1 }, data: { ...(intercept ? { status: 1 } : {}) } })',
        'export const run = (tx: any) => { const { patch_rating } = tx; return patch_rating.update({ where: { id: 1 }, data: { status: 2 } }) }',
        'export const run = (tx: any) => { const ratings = tx.patch_rating; return ratings.updateMany({ where: { id: 1 }, data: { status: 2 } }) }',
        "export const run = (tx: any) => tx['patch_comment'].update({ where: { id: 1 }, data: { status: 2 } })",
        'export const run = (tx: any) => { const write = tx.patch_comment.update; return write({ where: { id: 1 }, data: { status: 2 } }) }',
        'export const run = (tx: any) => transitionAll(tx.patch_resource, 1)',
        'export const run = (tx: any) => { const data = { status: 2 }; return tx.patch_comment.update({ where: { id: 1 }, data }) }',
        'export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1 }, data: buildData() })',
        'export const run = (tx: any, args: any) => tx.patch_rating.updateMany(args)',
        'export const run = (tx: any, rest: any) => tx.patch_resource.update({ where: { id: 1 }, ...rest })',
        'export const run = (tx: any, key: string) => tx.patch_resource.update({ where: { id: 1 }, [key]: { status: 1 } })',
        'export const run = (tx: any, fields: any) => tx.patch_comment.update({ where: { id: 1 }, data: { ...fields } })',
        'export const run = (tx: any, fields: any, flag: boolean) => tx.patch_comment.update({ where: { id: 1 }, data: { ...(flag ? fields : {}) } })',
        "export const run = (tx: any, fields: any, flag: boolean) => tx.patch_comment.update({ where: { id: 1 }, data: { ...(flag ? { content: 'x' } : fields) } })",
        'export const run = (tx: any, fields: any, flag: boolean) => tx.patch_comment.update({ where: { id: 1 }, data: { ...(flag ? { ...fields } : {}) } })',
        'export const run = (tx: any, key: string, flag: boolean) => tx.patch_comment.update({ where: { id: 1 }, data: { ...(flag ? { [key]: 2 } : {}) } })',
        'export const run = (tx: any, key: string) => tx.patch_comment.update({ where: { id: 1 }, data: { [key]: 2 } })',
        "export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1 }, data: { 'status': 2 } })",
        "export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1 }, 'data': { status: 2 } })",
        "export const run = (tx: any) => tx.patch_resource.upsert({ where: { id: 1 }, create: { name: 'x' }, update: { status: 1 } })",
        "export const run = (tx: any, patch: any) => tx.patch_resource.upsert({ where: { id: 1 }, create: { name: 'x' }, update: patch })",
        'export const run = (tx: any, s: number, id: number) => tx.$executeRaw`UPDATE patch_comment SET status = ${s} WHERE id = ${id}`',
        'export const run = (tx: any, n: string, s: number, id: number) => tx.$executeRaw`UPDATE patch_resource SET name = ${n}, status = ${s} WHERE id = ${id}`',
        'export const run = (tx: any, s: number, id: number) => tx.$executeRawUnsafe(\'update only "patch_rating" as r set "status" = $1 where r.id = $2\', s, id)',
        'export const run = (id: number) => Prisma.sql`INSERT INTO patch_comment (id, status) VALUES (${id}, 1) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status`',
        "export const run = (tx: any, s: number, id: number) => tx.$executeRaw`UPDATE patch_comment SET content = 'where', status = ${s} WHERE id = ${id}`",
        'export const run = (tx: any, fields: any) => tx.patch_comment.update({ where: { id: 1 }, data: fields satisfies object })',
        'export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1 }, data: { status: 2 } satisfies object })',
        'export const steps = (tx: any) => ({ where: () => tx.patch_comment.update({ where: { id: 1 }, data: { status: 2 } }) })',
        'export const run = (tx: any, fields: any) => tx.patch_comment.update({ where: { id: 1 }, data: { ...fields } as object })',
        'export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { patch_resource: { updateMany: { where: {}, data: { status: 1 } } } } })',
        'export const run = (tx: any) => tx.patch_report.update({ where: { id: 1 }, data: { comment: { update: { status: 2 } } } })',
        'export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { rating: { updateMany: [{ where: { id: 2 }, data: { status: 2 } }] } } })',
        "export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { resource: { upsert: { where: { id: 2 }, create: { name: 'x' }, update: { status: 1 } } } } })",
        'export const run = (tx: any, ops: any) => tx.patch.update({ where: { id: 1 }, data: { resource: ops } })',
        'export const run = (tx: any, args: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { updateMany: args } } })',
        'export const run = (tx: any, args: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { updateMany: [args] } } })',
        'export const run = (tx: any, fields: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { update: { where: { id: 2 }, data: fields } } } })',
        'export const run = (tx: any, fields: any) => tx.patch.update({ where: { id: 1 }, data: { rating: { updateMany: [{ where: { id: 2 }, data: fields }] } } })',
        'export const run = (tx: any, fields: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { update: { where: { id: 2 }, data: { ...fields } } } } })',
        'export const run = (tx: any, key: string) => tx.patch.update({ where: { id: 1 }, data: { comment: { update: { where: { id: 2 }, data: { [key]: 2 } } } } })'
      ],
      good: [
        "export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1, status: 0 }, data: { content: 'x' } })",
        'export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { status: 2 } })',
        'export const run = (tx: any) => tx.patch_resource.update({ where: { id: 1 }, data: { download: { increment: 1 } } })',
        'export const run = (tx: any, content: string) => tx.patch_comment.update({ where: { id: 1 }, data: { content, edited: true } })',
        'export const run = (tx: any, t: string[], p?: string[]) => tx.patch_resource.updateMany({ where: { id: 1 }, data: { type: { set: t }, ...(p ? { platform: { set: p } } : {}) } })',
        "export const run = (tx: any) => tx.patch_resource.upsert({ where: { id: 1 }, create: { name: 'x', status: 0 }, update: { name: 'x' } })",
        'export const run = (tx: any, prepared: any) => tx.patch_comment.create({ data: { ...prepared, status: 1 } })',
        'export const pick = (tx: any) => [tx.patch_comment.findMany, tx.patch_resource.count]',
        'export const count = (user: any, { _count }: any) => user._count.patch_resource + user.sender?._count.patch_comment + _count.patch_rating',
        'export const run = (tx: any, c: string, id: number) => tx.$executeRaw`UPDATE patch_comment SET content = ${c} WHERE id = ${id} AND status = 0`',
        'export const run = (tx: any, id: number) => tx.$executeRaw`UPDATE patch_resource SET download = download + 1 WHERE id = ${id}`',
        'export const run = (tx: any, p: string, id: number) => tx.$executeRaw`UPDATE patch_rating SET play_status = ${p} WHERE id = ${id}`',
        'export const run = (tx: any, c: string, id: number) => tx.$executeRaw`INSERT INTO patch_comment (id, content) VALUES (${id}, ${c}) ON CONFLICT (id) DO UPDATE SET content = EXCLUDED.content RETURNING id, status`',
        'export const run = (tx: any, id: number) => tx.$queryRaw`SELECT status FROM patch_resource WHERE id = ${id} FOR UPDATE`',
        'export const run = (tx: any, id: number) => tx.$executeRaw`INSERT INTO patch_rating_stat (patch_id, count) VALUES (${id}, 1) ON CONFLICT (patch_id) DO UPDATE SET count = EXCLUDED.count`',
        'export const run = (tx: any, s: number, id: number) => tx.$executeRaw`UPDATE patch_rating_like SET status = ${s} WHERE id = ${id}`',
        "export const run = (tx: any, id: number) => tx.$executeRaw`UPDATE patch_comment SET content = 'a' WHERE note = 'b' AND status = 0 AND id = ${id}`",
        "export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1 }, data: { content: 'x' } satisfies object })",
        "export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1 }, data: { content: 'x' } as object })",
        "export const run = (tx: any) => tx.patch_comment.update({ where: { id: 1 }, data: { reply: { create: { content: 'x', status: 1 } } } })",
        'export const run = (user: any, p: any) => { for (const r of user.patch_resource) r.id; const { patch_comment } = p._count; const { patch_rating } = _count; const { _count: { patch_resource } } = user; return patch_comment + patch_rating + patch_resource }',
        'export const run = (tx: any, links: any[]) => tx.patch_resource.update({ where: { id: 1 }, data: { links: { deleteMany: {}, create: links } } })',
        "export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { updateMany: { where: { status: 0 }, data: { content: 'x' } } } } })",
        "export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { rating: { updateMany: [{ where: { id: 2 }, data: { short_summary: 'x' } }] } } })",
        "export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { resource: { upsert: { where: { id: 2 }, create: { name: 'x', status: 0 }, update: { name: 'x' } } } } })",
        "export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { update: { where: { id: 2 }, data: { reply: { createMany: { data: [{ content: 'x', status: 1 }] } } } } } } })",
        'export const run = (tx: any, reply: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { update: { where: { id: 2 }, data: { reply: { create: { ...reply } } } } } } })',
        "export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { comment: { update: { where: { id: 2 }, data: { content: 'x' } satisfies object } } } })",
        'export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { patch_comment_like: { updateMany: { where: { id: 2 }, data: { status: 1 } } } } })'
      ]
    }
  },
  {
    id: 'inv-authz-01',
    statement:
      '角色值不得与数字字面量或 KUN_ROLE.<X> 比较, 权限判断一律走 can(subject, capability)',
    reason:
      '门槛散落成数字比较时, 调一次门槛要逐处找, 两次调整都留下了漏改的位置, 客户端的镜像也与服务端分叉过; constants/permission.ts 的能力表是门槛的唯一事实源',
    removeWhen: '角色不再是有序整数, 或权限改由数据库 / 外部授权服务承载',
    // 能力表本身要拿角色与门槛比较
    ignores: ['constants/role.ts', 'constants/permission.ts'],
    enforce: { kind: 'syntax', selectors: roleComparedToConstant() },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const deny = (payload: any) => payload.role < 4',
        'export const allow = (x: any) => 3 <= x.role',
        'export const official = (r: any) => r.user?.role > 2',
        'export const admin = (a: any) => a?.b.role >= 3',
        'export const isSuper = (role: number) => role === 4',
        'export const deny = (userRole: number) => userRole < 3',
        'export const notUser = (currentUserRole: number) => currentUserRole !== 1',
        'export const exempt = (options: any) => options.userRole >= 4',
        "export const creator = (user: any) => user['role'] == 2",
        'export const isSuper = (user: any) => user.role === KUN_ROLE.SUPER_ADMIN',
        'export const deny = (user: any) => KUN_ROLE.ADMIN > user.role',
        'export const admin = (user: any) => user.role! >= 3',
        'export const admin = (user: any) => (user.role as number) >= 3',
        'export const canDelete = (comment: any, uid: number, userRole: number) => comment.user_id !== uid && userRole < 3'
      ],
      good: [
        "export const admin = (payload: any) => can(payload, 'admin.access')",
        'export const same = (user: any, other: any) => user.role === other.role',
        'export const many = (x: any) => x.roleCount > 3',
        'export const label = (user: any) => KUN_ROLE_LABEL[toKunRole(user.role)]',
        'export const level = (LEVEL: any, role: number) => LEVEL[role] > 3',
        "export const assistant = (message: any) => message.role === 'assistant'",
        'export const self = (user: any) => user.uid === 4',
        'export const ordered = (role: number, threshold: number) => role >= threshold',
        'export const narrow = (user: any) => toKunRole(user.role)'
      ]
    }
  },
  {
    id: 'inv-authz-02',
    statement:
      '断言目标类型里出现 KunActor 的 as / <> 断言只许出现在会话解析器 (server/auth/session.ts 的 resolveKunSiteSession) 与测试 helper 里',
    reason:
      'KunActor 的品牌只存在于编译期, 代表「会话已校验、角色取自库里」; 随手断言等于把未校验的 payload 放行到所有按 KunActor 收参的权限判断',
    removeWhen: 'KunActor 品牌被移除',
    // 构造点: 会话校验后从库里取角色的唯一入口, 以及测试用的 actor 工厂
    ignores: [
      'server/auth/session.ts',
      'app/api/utils/__tests__/kunTestActor.ts'
    ],
    // 只看断言的目标类型子树 (含交叉 / 联合 / 泛型实参 / 命名空间限定 / import 类型),
    // 被断言的表达式里出现 KunActor (fn<KunActor>(x) as Other) 不算
    enforce: {
      kind: 'syntax',
      selectors: [
        ":matches(TSAsExpression, TSTypeAssertion) > .typeAnnotation Identifier[name='KunActor']"
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const forge = (payload: any) => payload as KunActor',
        'export const forge = (payload: KunGalgamePayload) => payload as KunGalgamePayload & KunActor',
        'export const forge = (payload: unknown) => payload as unknown as KunActor',
        'export const forge = (payload: any) => <KunActor>payload',
        'export const forge = (payload: any) => payload as KunActor | null',
        'export const forge = (list: any[]) => list as KunActor[]',
        'export const forge = (payload: any) => payload as Role.KunActor',
        "export const forge = (payload: any) => payload as import('~/constants/role').KunActor"
      ],
      good: [
        'export const uid = (actor: KunActor) => actor.uid',
        'export const keep = (payload: KunGalgamePayload & KunActor): KunActor => payload',
        'export const load = (payload: KunActor) => { const actor: KunActor = payload; return actor }',
        'export const pick = (x: unknown) => fn<KunActor>(x) as Other',
        'export const load = async (req: Request): Promise<KunActor | null> => verifyAndLoadUser(req)',
        'export const subject = (s: KunSubject) => s as KunSubject'
      ]
    }
  },
  {
    id: 'inv-authz-03',
    statement:
      '对象字面量里展开之后不得再写 role 键; 构造 KunActor 只许在会话解析器 (resolveKunSiteSession) 里',
    reason:
      '{ ...actor, role: 4 } 不需要断言就能得到带品牌的 KunActor (展开保留品牌, TS 不拦), 角色被换掉而 inv-authz-02 看不到',
    removeWhen: 'KunActor 品牌被移除, 或改为不可展开的类实例',
    // KunActor 只在服务端流动; 客户端的表单与 store 更新 ({ ...user, role }) 与它无关
    files: ['app/**', 'server/**', 'middleware/**', 'utils/**', 'lib/**'],
    // 测试的输入夹具常写 { ...baseInput, role: 2 }; 测试要的 actor 走 __tests__/kunTestActor.ts
    ignores: ['server/auth/session.ts', '**/__tests__/**'],
    // 只认写在展开之后的 role 键 (写在展开之前的会被展开盖掉, 换不掉角色):
    // ({ role: user.role, ..., ...extras }) 这类 role 在前的写法不报。
    // 展开的实参不限名字: ctx.actor、条件展开、任意变量名都算
    enforce: {
      kind: 'syntax',
      selectors: [`ObjectExpression > SpreadElement ~ Property${ROLE_KEY}`]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const forge = (payload: KunActor) => ({ ...payload, role: 4 })',
        'export const forge = (actor: KunActor, role: KunRole) => ({ ...actor, role })',
        "export const forge = (viewer: KunActor) => ({ ...viewer, 'role': 4 })",
        'export const forge = (user: any, row: any) => ({ ...user, name: row.name, role: toKunRole(row.role) })',
        'export const forge = (ctx: any) => ({ ...ctx.actor, role: KUN_ROLE.ADMIN })',
        'export const forge = (actor: KunActor, guest: KunSubject, ok: boolean) => ({ ...(ok ? actor : guest), role: 4 })'
      ],
      good: [
        'export const dto = (user: any) => ({ uid: user.id, role: user.role })',
        'export const dto = (user: any, redirectConfig: object) => ({ uid: user.id, role: user.role, ...redirectConfig })',
        "export const rename = (payload: any) => ({ ...payload, name: 'x' })",
        'export const nested = (payload: any) => ({ ...payload, user: { role: 4 } })',
        'export const flag = (payload: any, role: string) => ({ ...payload, [role]: true })',
        'export const strip = ({ role, ...rest }: any) => ({ ...rest })'
      ]
    }
  },
  {
    id: 'inv-authz-04',
    statement: 'kunTestActor 只许在 __tests__ 下导入',
    reason:
      '它是测试里构造 KunActor 的入口, 任何 uid 与角色都能造出带品牌的操作者; 生产代码导入它等于绕过会话校验, 而且是最顺手的一种绕法',
    removeWhen: 'KunActor 品牌被移除',
    ignores: ['**/__tests__/**'],
    enforce: {
      kind: 'import',
      sources: [/(^|\/)__tests__\/kunTestActor(\.[cm]?[jt]sx?)?$/]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'",
        "import { kunTestActor } from './utils/__tests__/kunTestActor.ts'",
        "import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor.js'",
        "export { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'"
      ],
      good: [
        "import type { KunActor } from '~/constants/role'",
        "import { verifyHeaderCookie } from '~/middleware/_verifyHeaderCookie'"
      ]
    }
  },
  {
    id: 'inv-server-01',
    aliases: ['T05'],
    statement:
      "不写 'use server' 指令 (文件首行与函数体内都算); 只在服务端被 await 的读取器首行写 import 'server-only'",
    reason:
      "'use server' 不是「仅服务端」标记: 它把模块的每个导出登记成可被直接 POST 的 Server Function, 入参来自客户端, 调用不经页面守卫。全仓的 actions.ts 只被 page / layout 在服务端调用, 带着这个指令等于多出一批没人校验入参的端点",
    removeWhen:
      '出现确实要由客户端调用的 Server Function 时, 把那个文件加进本条的 ignores, 并在函数内自行校验入参与鉴权',
    enforce: {
      kind: 'syntax',
      selectors: ["ExpressionStatement[directive='use server']"]
    },
    examples: {
      file: 'app/kunInvariantExample.ts',
      bad: [
        "'use server'\nexport const load = async () => 1",
        'export const save = async () => {\n  "use server"\n  return 1\n}'
      ],
      good: [
        "import 'server-only'\nexport const load = async () => 1",
        "export const label = 'use server'"
      ]
    }
  },
  {
    id: 'inv-layer-01',
    aliases: ['T78'],
    statement:
      'app/ 之外的模块不得值导入 app/** (静态导入、转出与 import() 都算, 纯类型导入除外): app/ 是传输层, 被 app/ 之外复用的服务端代码放 server/<域>/',
    reason:
      '被多个入口复用的服务端代码曾经没有合法落点, 只能留在第一个用到它的路由目录里; cron 任务、审核 worker、proxy 侧鉴权与运维脚本要复用它, 就反向伸手进 app/api。结果是 14 个目录落在同一个目录级的环里, 「server 不得依赖 app」无从执行; 会话存储、渲染管线、各域的缓存失效都在客户端边界守护 (__tests__/client-bundle-boundary.test.ts) 当时的保护面之外。39 个被反向依赖的模块按依赖闭包一次搬到 server/ 之后, 这条才第一次能零豁免上线。import() 也拦: 被静态规则挡住时, 改成懒加载是最顺手的绕法。测试不拦 (server 下的用例要拿路由与服务放在一起比)。说明符按写法认 (~/app/、./app/、../app/): 仓库里没有第二个叫 app 的目录; 绕着写的路径 (~/./app、../server/../app)、拼出来的 import() 与 createRequire 它看不到',
    removeWhen: '依赖方向改由构建工具或模块边界机制执法',
    ignores: ['app/**', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `ImportDeclaration[source.value=${APP_SOURCE}][importKind!='type'] > :matches(ImportDefaultSpecifier, ImportNamespaceSpecifier, ImportSpecifier[importKind!='type'])`,
        // 只为副作用导入, 没有成员
        `ImportDeclaration[source.value=${APP_SOURCE}][specifiers.length=0]`,
        `ExportNamedDeclaration[source.value=${APP_SOURCE}][exportKind!='type'] > ExportSpecifier[exportKind!='type']`,
        `ExportAllDeclaration[source.value=${APP_SOURCE}][exportKind!='type']`,
        `ImportExpression[source.value=${APP_SOURCE}]`,
        `ImportExpression[source.type='TemplateLiteral'][source.expressions.length=0][source.quasis.0.value.cooked=${APP_SOURCE}]`
      ]
    },
    examples: {
      file: 'server/kunInvariantExample.ts',
      bad: [
        "import { getHomeData } from '~/app/api/home/service'",
        "import { getHomeData } from '../app/api/home/service'",
        "import { getHomeData } from '../../app/api/home/service.ts'",
        "import { kunGetActions } from './app/actions'",
        "import * as home from '~/app/api/home/service'",
        "import { type HomeData, getHomeData } from '~/app/api/home/service'",
        "import '~/app/api/home/service'",
        "export { getHomeData } from '~/app/api/home/service'",
        "export * from '~/app/api/home/service'",
        "export const load = () => import('~/app/api/home/service')",
        'export const load = () => import(`~/app/api/home/service`)'
      ],
      good: [
        "import type { GalgameListResponse } from '~/app/api/utils/galgameListCache'",
        "import { type GalgameListResponse } from '~/app/api/utils/galgameListCache'",
        "export type { GalgameListResponse } from '~/app/api/utils/galgameListCache'",
        "export type Loader = typeof import('~/app/api/home/service')",
        "import { recalcPatchType } from '~/server/patch/resource/_helper'",
        "import { apply } from './apply'",
        "import { helper } from '~/scripts/app/helper'"
      ]
    }
  },
  {
    id: 'inv-viewer-01',
    aliases: ['T05'],
    statement:
      'Route Handler、app/api 与 server 下的模块不得导入 server/viewer/fromHeaders、utils/actions 下读请求上下文的 helper 和页面读取器 (app 下的 actions.ts), 请求视角经 server/viewer/fromRequest 建一次后往下传',
    reason:
      'fromHeaders 靠 React cache 让一次渲染共用同一个视角上下文, 而 cache 只在渲染过程中去重: Route Handler 里每调一次都会新建上下文并重新校验会话, 校验带登录会话的续期与清理 (Redis 读写)。app/api 与 server 下的 service 同时被路由与页面调用, 自己去取上下文就会落进这条路径, 所以只收调用方传进来的视角。本条只认直接的静态导入: 经别的模块转一手、或用 import() 动态加载, 它看不到',
    removeWhen: 'utils/actions 与 fromHeaders 不再依赖 React cache 去重',
    // Route Handler 与图标 / 站点地图这类元数据路由都不在渲染过程里
    files: [
      'app/api/**',
      'server/**',
      'app/**/route.{ts,tsx,js,jsx}',
      'app/**/{opengraph-image,twitter-image,icon,apple-icon,sitemap,robots,manifest}.{ts,tsx,js,jsx}'
    ],
    // 测试要把路由与页面读取器放在一起比
    ignores: ['**/__tests__/**'],
    enforce: {
      kind: 'import',
      sources: [
        /(^|\/)server\/viewer\/fromHeaders(\.[cm]?[jt]sx?)?$/,
        // safeParseSchema 只是 zod 包装, 不读请求
        /(^|\/)utils\/actions\/(?!safeParseSchema(\.[cm]?[jt]sx?)?$)/,
        // 页面读取器内部经 fromHeaders 取上下文; 路由要同样的数据就调它背后的 service
        /^(~\/app\/|\.{1,2}\/)(.*\/)?actions(\.[cm]?[jt]sx?)?$/
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { getViewerContext } from '~/server/viewer/fromHeaders'",
        "import { getViewerContext } from '../../server/viewer/fromHeaders.ts'",
        "import { verifyHeaderCookie } from '~/utils/actions/verifyHeaderCookie'",
        "import { parseSuperAdminAction } from '~/utils/actions/parseSuperAdminAction'",
        "import { kunGetActions } from '~/app/actions'",
        "import { kunGetActions } from '../../tag/[id]/actions'"
      ],
      good: [
        "import { viewerContextFromRequest } from '~/server/viewer/fromRequest'",
        "import { getHomeData } from '~/app/api/home/service'",
        "import { verifyHeaderCookie } from '~/middleware/_verifyHeaderCookie'",
        "import { safeParseSchema } from '~/utils/actions/safeParseSchema'",
        "import type { ViewerContext } from '~/server/viewer/context'"
      ]
    }
  },
  {
    id: 'inv-viewer-02',
    aliases: ['T05'],
    statement:
      '设置 store 写出的 cookie (kun-patch-setting-store|state|data|…) 的名字只许写在 server/viewer/context.ts: 服务端只在这一处读分级设置, 旧版本客户端留下的屏蔽标签副本不读',
    reason:
      '这些 cookie 没有签名。分级设置只能对有效会话采信; 屏蔽列表的权威值在库里, 鉴权时已经加载, 服务端不接受客户端带来的副本 (副本曾被采信, 为此攒下一串先解析后验签、坏值与空值区分、int4 过滤之类的手工守卫)。此前 Route Handler 与页面各有一族 helper 各读一遍, 三次可见性缺陷都是一侧改了另一侧没改 (匿名请求带 kunNsfwEnable=all 曾经 /api 拿到 NSFW 列表 52 天)。再出现第二个读取点, 两边就又得靠注释保持一致。本条按字符串字面量认名字, 防的是顺手再写一个读取点; 把名字拆开拼出来它看不到',
    removeWhen: '服务端不再读设置 store 的 cookie',
    // 全仓执法 (components 下也有服务端组件); 本文件要在说明与样例里写出这个名字
    ignores: ['server/viewer/context.ts', '**/__tests__/**', 'lint/**'],
    enforce: {
      kind: 'syntax',
      selectors: [],
      strings: [/kun-patch-setting-store\|state\|data\|/]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "export const name = 'kun-patch-setting-store|state|data|kunNsfwEnable'",
        'export const read = (cookies: Record<string, string>, key: string) => cookies[`kun-patch-setting-store|state|data|${key}`]'
      ],
      good: [
        "import { viewerContextFromRequest } from '~/server/viewer/fromRequest'",
        "export const storeName = 'kun-patch-setting-store'"
      ]
    }
  },
  {
    id: 'inv-auth-01',
    aliases: ['T07'],
    statement:
      'time2fa 只许在 server/auth/secondFactor.ts 里导入, 其余一律用它导出的 verifySecondFactor / verifyEnrollmentCode / issueBackupCodes / createTotpKey',
    reason:
      'time2fa 的 validate 是纯函数, 只回布尔值: 不登记已用的时间步, 漂移窗口只能逐处传参, 也不计尝试次数。曾有 4 处裸调用, 每处都缺这三样 (同一个码在它的 30 秒内可跨入口重放, 跨步长到达的正确码被拒, 设置页可以无限次猜); 「防 2FA 暴力破解」那次修复改了两个设置页路由, 预算却只接到了登录一处。与本表其它 import 类规则一样, 只认静态导入',
    removeWhen: '全仓不再使用 time2fa',
    // 测试要自己算出真实的验证码
    ignores: ['server/auth/secondFactor.ts', '**/__tests__/**'],
    // 子路径 (time2fa/dist/…) 一并算
    enforce: { kind: 'import', sources: [/^time2fa(\/|$)/] },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { Totp } from 'time2fa'",
        "import { generateBackupCodes } from 'time2fa'",
        "export { Hotp } from 'time2fa'",
        "import { Totp } from 'time2fa/dist/index.mjs'"
      ],
      good: [
        "import { verifySecondFactor } from '~/server/auth/secondFactor'",
        "import { toDataURL } from 'qrcode'",
        "import { time } from 'time2fa-like'"
      ]
    }
  },
  {
    id: 'inv-auth-02',
    aliases: ['T07'],
    statement:
      'verifyPassword 只许在 server/auth/** 与登录路由里导入 (具名或整模块命名空间都算); 已登录后要验当前密码的操作走 server/auth/stepUp.ts 的 requireStepUp',
    reason:
      '裸调 verifyPassword 没有尝试预算: 设置页曾有两处, 持会话的人可以无限次猜当前密码, 每次还白耗一轮 argon2。requireStepUp 先预留额度再读凭据、校验, 哪种操作要验密码由它的策略表决定',
    removeWhen: 'verifyPassword 不再从 algorithm 模块导出',
    // 测试要拿 verifyPassword 核对落库的哈希
    ignores: [
      'server/auth/**',
      'app/api/auth/login/route.ts',
      '**/__tests__/**'
    ],
    enforce: {
      kind: 'import',
      // 按文件名认, 相对路径 (../auth/algorithm、./algorithm) 也算; 全仓只有这一个 algorithm 模块
      sources: [/(^|\/)algorithm(\.[cm]?[jt]sx?)?$/],
      importNames: ['verifyPassword', '*']
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { verifyPassword } from '~/server/auth/algorithm'",
        "import { hashPassword, verifyPassword } from '~/server/auth/algorithm'",
        "import { verifyPassword as check } from '../../server/auth/algorithm.ts'",
        "import { verifyPassword } from '../auth/algorithm'",
        "import { verifyPassword } from './algorithm'",
        "import * as algorithm from '~/server/auth/algorithm'",
        "export * from '~/server/auth/algorithm'"
      ],
      good: [
        "import { hashPassword } from '~/server/auth/algorithm'",
        "import { requireStepUp } from '~/server/auth/stepUp'"
      ]
    }
  },
  {
    id: 'inv-auth-03',
    aliases: ['T07'],
    statement:
      'checkTotp 与 consumeTwoFactorBackupCode 只许在 server/auth/** 与登录第二步的路由里导入; 其余入口验第二因子走 requireStepUp (或 verifySecondFactor / verifyEnrollmentCode)',
    reason:
      '这两个函数只做校验与消费, 不带尝试预算: 登录第二步有自己按 challenge 的预约, 所以直接用它们; 别的入口直接调, 等于又多一个可以无限次猜验证码或备份码的地方 (备份码的消费还要与它授权的变更同一个事务, 见 consumeStepUpBackupCode)',
    removeWhen: '登录第二步也改走带预算的统一入口, 这两个函数不再从模块导出',
    ignores: [
      'server/auth/**',
      'app/api/auth/verify-2fa/route.ts',
      '**/__tests__/**'
    ],
    enforce: {
      kind: 'import',
      sources: [/(^|\/)(secondFactor|twoFactorBackupCode)(\.[cm]?[jt]sx?)?$/],
      importNames: ['checkTotp', 'consumeTwoFactorBackupCode', '*']
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { checkTotp } from '~/server/auth/secondFactor'",
        "import { consumeTwoFactorBackupCode } from '~/server/auth/twoFactorBackupCode'",
        "import * as secondFactor from '../../server/auth/secondFactor'",
        "export * from '~/server/auth/twoFactorBackupCode'"
      ],
      good: [
        "import { verifySecondFactor } from '~/server/auth/secondFactor'",
        "import { hashTwoFactorBackupCode } from '~/server/auth/twoFactorBackupCode'",
        "import { secondFactorCodeSchema } from '~/validations/secondFactor'",
        "import { requireStepUp } from '~/server/auth/stepUp'"
      ]
    }
  },
  {
    id: 'inv-auth-04',
    aliases: ['T09'],
    statement:
      'server/auth/** 之外, user 表的 update / updateMany / upsert 写入体必须是行内对象字面量, 里面不得出现凭据与权限列 (password、email、enable_2fa、two_factor_secret、two_factor_backup、role、status、security_stamp), 也不得展开或用计算键; 这些列经 server/auth/securityEvents.ts 的 applyKunCredentialChange 写, 提交之后调 finishKunSecurityEvent',
    reason:
      '「哪个账号事件吊销什么」只写在 KUN_SECURITY_POLICY 一张表里, 安全戳与凭据写在同一条语句里。绕过它直接写凭据, 新的写路径就不刷新戳、不吊销会话 (曾有 4 条安全写路径一个会话都不吊销, 要逐个路由去审); 写入体里的展开 (...rest)、先放进变量的写入体、条件表达式的写入体都能带着 role / status / email 写进去而语法上看不见 (后台编辑用户的 ...rest 曾是唯一的逃逸点), 所以写入体必须是字面量。本条只认 <x>.user.<method>(...) 的形状: 把 delegate 解构出来、raw SQL 看不到',
    removeWhen: '凭据列不再由应用层写入',
    files: [
      'app/**/*.ts',
      'server/**/*.ts',
      'lib/**/*.ts',
      'utils/**/*.ts',
      'scripts/**/*.ts'
    ],
    // migration/ 里是一次性的存量修复脚本 (备份码改存哈希), 不是账号事件
    ignores: ['server/auth/**', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `${USER_PAYLOAD} > Property${keyIs(`/^(${CREDENTIAL_COLUMNS})$/`)}`,
        `${USER_PAYLOAD} > :matches(SpreadElement, Property[computed=true])`,
        `${USER_UPDATE} > ObjectExpression > Property${keyIs('/^(data|update)$/')}${NOT_INLINE_VALUE}`
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "export const run = (prisma: any) => prisma.user.update({ where: { id: 1 }, data: { password: 'h' } })",
        "export const run = (tx: any) => tx.user.updateMany({ where: { id: 1, email: 'a' }, data: { email: 'b' } })",
        'export const run = (ctx: any) => ctx.tx.user.updateMany({ where: { id: 1 }, data: { role: { set: 2 } } })',
        'export const run = (prisma: any) => prisma.user.update({ where: { id: 1 }, data: { status: 2 } as any })',
        "export const run = (prisma: any) => prisma.user.upsert({ where: { id: 1 }, create: { name: 'x' }, update: { enable_2fa: false } })",
        'export const run = (prisma: any, rest: any) => prisma.user.update({ where: { id: 1 }, data: { name: rest.name, ...rest } })',
        "export const run = (prisma: any, key: string) => prisma.user.update({ where: { id: 1 }, data: { [key]: 'x' } })",
        "export const run = (prisma: any) => prisma.user.update({ where: { id: 1 }, data: { 'two_factor_secret': '' } })",
        'export const run = (prisma: any, h: string) => { const data = { password: h }; return prisma.user.update({ where: { id: 1 }, data }) }',
        "export const run = (prisma: any, flag: boolean) => prisma.user.update({ where: { id: 1 }, data: flag ? { email: 'a' } : { name: 'b' } })"
      ],
      good: [
        "export const run = (prisma: any) => prisma.user.update({ where: { id: 1, status: 0 }, data: { name: 'x' } })",
        'export const run = (prisma: any) => prisma.user.updateMany({ where: { id: 1, role: { lt: 2 } }, data: { moemoepoint: { increment: 1 } } })',
        "export const run = (prisma: any) => prisma.user.create({ data: { name: 'x', email: 'a', password: 'h' } })",
        'export const run = (prisma: any) => prisma.patch.update({ where: { id: 1 }, data: { status: 1 } })',
        "export const run = (prisma: any) => applyKunCredentialChange(prisma, { uid: 1, event: 'password-reset', data: { password: 'h' } })"
      ]
    }
  },
  {
    id: 'inv-auth-05',
    aliases: ['T09'],
    statement:
      'deleteKunToken 与 deleteOtherKunTokenSessions 只许在 server/auth/** 里导入; 账号事件之后的吊销一律经 securityEvents.ts 的 finishKunSecurityEvent, 由策略表决定删哪些会话',
    reason:
      '提交之后逐个删 Redis 键是卫生清理, 吊销是否成立由安全戳决定; 每个写路径各自记得调删键函数, 新路径照样会漏, 而且看不出这个事件该删全部、删其它还是都不删。只登出这一个会话的 deleteKunTokenSession 不在此列。与本表其它 import 类规则一样只认静态导入, import() 动态加载看不到',
    removeWhen: '这两个函数不再从模块导出',
    ignores: ['server/auth/**', '**/__tests__/**'],
    enforce: {
      kind: 'import',
      sources: [/(^|\/)server\/auth\/session(\.[cm]?[jt]sx?)?$/],
      importNames: ['deleteKunToken', 'deleteOtherKunTokenSessions', '*']
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { deleteKunToken } from '~/server/auth/session'",
        "import { deleteOtherKunTokenSessions } from '~/server/auth/session'",
        "import { deleteKunToken as revoke } from '../../server/auth/session.ts'",
        "import * as session from '~/server/auth/session'",
        "export * from '~/server/auth/session'"
      ],
      good: [
        "import { finishKunSecurityEvent } from '~/server/auth/securityEvents'",
        "import { deleteKunTokenSession } from '~/server/auth/session'",
        "import { resolveKunSiteSession } from '~/server/auth/session'"
      ]
    }
  },
  {
    id: 'inv-route-01',
    aliases: ['T10'],
    statement:
      '导出的 HTTP 方法一律写成 export const <方法> = kunRoute.<同名小写方法>({ ... }): 参数是行内对象字面量, auth、capability、order、form 是字面量; 身份从 handler 的 actor 取, 不再调 verifyHeaderCookie, 声明 public 的 handler 里也不建视角上下文',
    reason:
      '访问级别以前写在 handler 体内, 是一段整段删掉也能通过类型、lint 与测试的语句: 外部抓取五路由匿名可达约 5 个月、@提及搜索约 18 个月, 都靠人工评审才发现; 「调了 verifyHeaderCookie 却不判空」的可选登录与忘了拦截在代码上长得一样。做成入口定义上的必填字面量后, 漏写编译不过, app/api/__tests__/routeManifest.test.ts 才能静态读出全站访问清单',
    removeWhen: 'Route Handler 改由别的、同样带必填访问声明的机制定义',
    files: ['app/**/route.ts'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `ExportNamedDeclaration > FunctionDeclaration[id.name=${HTTP_METHOD}]`,
        `ExportSpecifier[exported.name=${HTTP_METHOD}]`,
        `${ROUTE_EXPORT}:not([init.type='CallExpression'][init.callee.type='MemberExpression'][init.callee.object.name='kunRoute'])`,
        ...HTTP_METHODS.map(
          (method) =>
            `${ROUTE_EXPORT}[id.name='${method}'][init.callee.object.name='kunRoute']:not([init.callee.property.name='${method.toLowerCase()}'])`
        ),
        `${KUN_ROUTE_CALL}:not([arguments.length=1][arguments.0.type='ObjectExpression'])`,
        `${KUN_ROUTE_CALL} > ObjectExpression > :matches(SpreadElement, Property[computed=true])`,
        `${KUN_ROUTE_CALL} > ObjectExpression:not(:has(> Property[key.name='auth']))`,
        `${KUN_ROUTE_CALL} > ObjectExpression > Property[key.name=/^(auth|capability|order|form)$/]:not([value.type='Literal'])`,
        "CallExpression[callee.name='verifyHeaderCookie']",
        // esquery 的 :has 里多级子选择器 (> A > B) 不生效, 要逐级嵌套
        `${KUN_ROUTE_CALL}:has(> ObjectExpression:has(> Property[key.name='auth'][value.value='public'])) CallExpression[callee.name='viewerContextFromRequest']`
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample/route.ts',
      bad: [
        'export async function GET() { return Response.json({}) }',
        'export const POST = async () => Response.json({})',
        'const handler = kunRoute.get({ auth: "public", handler: async () => ({}) })\nexport { handler as GET }',
        'const handler = kunRoute.get({ auth: "public", handler: async () => ({}) })\nexport const GET = handler',
        'export const POST = kunRoute.get({ auth: "public", handler: async () => ({}) })',
        'export const GET = kunRoute.get(def)',
        'export const GET = kunRoute.get({ ...def })',
        'export const GET = kunRoute.get({ handler: async () => ({}) })',
        'export const GET = kunRoute.get({ auth: level, handler: async () => ({}) })',
        "export const GET = kunRoute.get({ auth: 'user', capability: cap, handler: async () => ({}) })",
        "export const GET = kunRoute.get({ ['auth']: 'public', handler: async () => ({}) })",
        "export const GET = kunRoute.get({ auth: 'optional', handler: async ({ req }) => ({ uid: (await verifyHeaderCookie(req))?.uid }) })",
        "export const GET = kunRoute.get({ auth: 'public', handler: async ({ req }) => viewerContextFromRequest(req).listView() })"
      ],
      good: [
        "export const GET = kunRoute.get({ auth: 'public', handler: async () => ({}) })",
        "export const DELETE = kunRoute.delete({ auth: 'user', capability: 'admin.access', input: schema, handler: async ({ input }) => input })",
        "export const POST = kunRoute.post({ auth: 'user', order: 'auth-first', form: true, input: schema, legacyDeny: { unauthenticated: '用户未认证' }, handler: async () => ({}) })",
        "export const GET = kunRoute.get({ auth: 'optional', handler: async ({ req }) => viewerContextFromRequest(req).listView() })",
        "export const runtime = 'nodejs'\nexport const dynamic = 'force-dynamic'"
      ]
    }
  },
  {
    id: 'inv-tx-01',
    aliases: ['T13'],
    statement:
      '事务一律经 server/db/tx.ts 的 kunTx 开启, 不直接碰 $transaction (调用、取引用、解构都不行)',
    reason:
      'prisma.$transaction 的回调 return 即提交, 而本仓的业务失败是 return 字符串: 回调里顺手 return 一句错误就带着已做的写入提交了 (8289bef4 提交出公开可见的孤儿 patch 行, 63fbe3f2 泄漏永久公开的 S3 对象); 挂在 .catch 上的清理在回调 resolve 时又被整个绕过。kunTx 的回调类型不收字符串, 回滚、有意提交与两种结果之后的动作都由执行器负责',
    removeWhen: '事务不再由 Prisma 的交互式事务承载',
    // 迁移脚本与 scripts/ 是一次性的离线程序, 各自管理事务; 测试要 mock / 直接驱动它
    ignores: [
      'server/db/tx.ts',
      'migration/**',
      'scripts/**',
      '**/__tests__/**'
    ],
    enforce: {
      kind: 'syntax',
      selectors: [
        "MemberExpression[property.name='$transaction']",
        "MemberExpression[property.value='$transaction']",
        "MemberExpression > TemplateLiteral.property:has(TemplateElement[value.raw='$transaction'])",
        "ObjectPattern > Property[key.name='$transaction']",
        "ObjectPattern > Property[key.value='$transaction']"
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const run = (prisma: any) => prisma.$transaction(async (tx: any) => tx.user.count())',
        'export const run = (prisma: any) => prisma.$transaction([prisma.user.count()])',
        'export const run = (tx: any) => tx.$transaction(async (inner: any) => inner.user.count())',
        "export const run = (prisma: any) => prisma['$transaction'](async (tx: any) => tx.user.count())",
        'export const run = (prisma: any) => prisma[`$transaction`](async (tx: any) => tx.user.count())',
        'export const run = (prisma: any) => { const begin = prisma.$transaction; return begin.call(prisma, async (tx: any) => tx.user.count()) }',
        'export const run = (prisma: any) => { const { $transaction } = prisma; return $transaction(async (tx: any) => tx.user.count()) }',
        "export const run = (prisma: any) => { const { ['$transaction']: begin } = prisma; return begin(async (tx: any) => tx.user.count()) }"
      ],
      good: [
        "export const run = () => kunTx('user.count', async ({ tx }) => ({ count: await tx.user.count() }))",
        "export type Itx = Omit<Prisma.TransactionClient, '$transaction'>",
        'export const run = (tx: any, id: number) => tx.$queryRaw`SELECT id FROM "user" WHERE id = ${id} FOR UPDATE`'
      ]
    }
  },
  {
    id: 'inv-lock-01',
    aliases: ['T46'],
    statement:
      '通告锁只经 server/db/locks.ts 的 lockAdvisory 取, 域号只在它的 ADVISORY_DOMAIN 登记; 别处的字符串与模板里不写 pg_advisory* (按函数名的后半段 advisory_lock / advisory_xact_lock / advisory_unlock 认, 前缀被插值切开也认)',
    reason:
      '域号曾是散在 7 个文件里的魔数 (481004 抄了三份), 新域取哪个号只能靠各文件的注释互相转述; 取锁的 helper 在类型上又接受顶层 prisma, 锁落到自动提交的连接上语句一结束就放了, 串行化静默失效而测试全绿。收进一处之后域用键名、撞不了号, 取锁前断言拿到的是事务客户端。看不到的: 函数名的后半段也是拼出来的 (字符串拼接、join、Prisma.raw)、从 .sql 文件读进来的语句、db/migrations 里包一层的库函数',
    removeWhen: '应用不再使用 PostgreSQL 的通告锁',
    // 迁移执行器在自己的 pg 连接上取会话级的锁 (域号同样登记在 locks.ts), 别的脚本不豁免;
    // lint/ 自己的样例串会被 strings 命中
    ignores: [
      'server/db/locks.ts',
      'scripts/db/lib/runtime.ts',
      'lint/**',
      '**/__tests__/**'
    ],
    enforce: {
      kind: 'syntax',
      selectors: [],
      strings: [/advisory_(?:xact_)?(?:un)?lock/i]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const run = (tx: any, id: number) => tx.$executeRaw`SELECT pg_advisory_xact_lock(${481003}::int, ${id}::int)`',
        'export const run = (tx: any, ids: number[]) => tx.$executeRaw`SELECT pg_advisory_xact_lock(${481002}::int, k) FROM unnest(${ids}::int[]) AS t(k) ORDER BY k`',
        "export const run = (tx: any) => tx.$queryRawUnsafe('select PG_ADVISORY_XACT_LOCK(481004, 1)')",
        "export const run = (client: any) => client.query('SELECT pg_try_advisory_lock($1::int, 0) AS locked', [481010])",
        'export const run = (tx: any, id: number) => tx.$executeRaw`SELECT pg_advisory_lock(${id})`',
        "export const run = (tx: any, wait: boolean, id: number) => tx.$queryRaw`SELECT pg_${wait ? '' : 'try_'}advisory_xact_lock(${481002}::int, ${id}::int)`",
        "export const run = (client: any) => client.query('SELECT pg_advisory_unlock_all()')"
      ],
      good: [
        "import { lockAdvisory } from '~/server/db/locks'\nexport const run = (tx: any, patchId: number) => lockAdvisory(tx, 'ratingStat', patchId)",
        'export const run = (tx: any, id: number) => tx.$queryRaw`SELECT id FROM patch WHERE id = ${id} FOR NO KEY UPDATE`',
        '// pg_advisory_xact_lock 的域号登记在 server/db/locks.ts\nexport const a = 1',
        "export const q = `SELECT pid FROM pg_locks WHERE locktype = 'advisory'`"
      ]
    }
  },
  {
    id: 'inv-lock-02',
    aliases: ['T46'],
    statement:
      'server/db/locks.ts 只许类型导入 (import type), 不带任何运行时依赖',
    reason:
      '迁移执行器 scripts/db/lib/runtime.ts 从它取通告锁的域号, 而执行器不能加载 ~/prisma: 那会读 .env、建连接池, 命令跑完还要等 30 秒空闲超时才退出。这个文件里多一条运行时导入 (Prisma.join、prisma 单例) 没有任何测试会红',
    removeWhen: '迁移执行器不再从 server/db/locks.ts 导入',
    files: ['server/db/locks.ts'],
    enforce: { kind: 'import', sources: [/./], allowTypeImports: true },
    examples: {
      file: 'server/db/locks.ts',
      bad: [
        "import { Prisma } from '~/prisma/generated/prisma/client'",
        "import { prisma } from '~/prisma/index'",
        "import { prisma, type KunTx } from '~/prisma/index'",
        "export { prisma } from '~/prisma/index'"
      ],
      good: [
        "import type { KunTx } from '~/prisma/index'",
        "import { type KunTx } from '~/prisma/index'",
        "export type { KunTx } from '~/prisma/index'"
      ]
    }
  },
  {
    id: 'inv-fetch-01',
    aliases: ['T16'],
    statement:
      'kunFetch* 的返回值不得以语句形式丢弃; 确实不看结果的请求写成 void kunFetchXxx(...) 并注明原因',
    reason:
      'kunFetch 不抛异常: 断网、非 2xx 与业务拒绝都以字符串返回。把调用写成一条语句就是把失败当成功 (删除评价、删除资源、标签与会社选择器都曾在请求失败后照常提示成功并改动本地状态), 类型系统拦不住这种写法',
    removeWhen:
      'kunFetch 的失败改回异常通道, 或返回值换成不消费就编译不过的类型',
    enforce: {
      kind: 'syntax',
      selectors: [
        `ExpressionStatement > AwaitExpression > ${KUN_FETCH_CALL}`,
        `ExpressionStatement > ${KUN_FETCH_CALL}`
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "export const run = async () => { await kunFetchPost('/user/status/logout') }",
        "export const run = () => { kunFetchPut('/patch/resource/download', { id: 1 }) }",
        "export const run = async () => { await kunFetchDelete<KunResponse<{}>>('/patch/rating', { id: 1 }) }"
      ],
      good: [
        "export const run = () => { void kunFetchPut('/patch/resource/download', { id: 1 }) }",
        "export const run = async () => { const res = await kunFetchPost('/user/status/logout'); return typeof res === 'string' }",
        "export const run = () => kunFetchGet('/tag/all').then((res) => res)",
        "export const run = async () => { kunErrorHandler(await kunFetchGet('/tag/all'), () => {}) }"
      ]
    }
  },
  {
    id: 'inv-api-01',
    aliases: ['T73'],
    statement:
      'kunFetch* 的地址是字面量时不写类型实参, 出入参由 types/api/contract 从那个 route.ts 的 handler 推出; 只有动态地址 (带插值的模板字符串、变量) 才自己写 <T>',
    reason:
      '写了 <T> 的调用解析到不查路由的签名: 地址拼错、方法不对、请求体与 schema 不符、出参与 handler 的实际返回不符都不再报错。T73 之前出参全由调用点手写, 屏蔽评论、查重、登录、2FA 状态、会社抓取等处写的形状与服务端实际回的不一样, 类型检查一处也没报。本条只按语法认字面量: 先存进变量再传的字面量认不出来, tsc 那边写了 <T> 也照样放行',
    removeWhen:
      'kunFetch 的出入参不再从 handler 推导, 或去掉不查路由的那个签名',
    ignores: ['**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `${KUN_FETCH_CALL}[typeArguments][arguments.0.type='Literal']`,
        `${KUN_FETCH_CALL}[typeArguments][arguments.0.type='TemplateLiteral'][arguments.0.expressions.length=0]`,
        `${KUN_FETCH_CALL}[typeArguments][arguments.0.type='ConditionalExpression'][arguments.0.consequent.type='Literal'][arguments.0.alternate.type='Literal']`
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "export const run = () => kunFetchGet<{ total: number }>('/admin/resource', { page: 1, limit: 30 })",
        'export const run = () => kunFetchPost<KunResponse<{}>>(`/user/status/logout`)',
        "export const run = (create: boolean) => kunFetchPost<{}>(create ? '/user/profile/favorite/folder' : '/user/appeal')"
      ],
      good: [
        "export const run = () => kunFetchGet('/admin/resource', { page: 1, limit: 30 })",
        'export const run = (id: number) => kunFetchGet<{ x: number }>(`/message/conversation/${id}`)',
        'export const run = (path: string) => kunFetchPost<{ items: number[] }>(path)'
      ]
    }
  },
  {
    id: 'inv-api-02',
    aliases: ['T73'],
    statement:
      'app/api、server、lib、middleware、prisma、utils/actions 不得导入 types/api/contract 与 types/api/routes.gen (纯类型导入也算)',
    reason:
      '这两个模块从 route.ts 里 handler 的类型推出 kunFetch 的出入参, 只给客户端用。服务端代码导入它们, handler 的返回类型就可能经它们依赖自己的推导, tsc 报 TS7022 (循环引用推成隐式 any), 而且报在离这条导入很远的 handler 上',
    removeWhen: 'kunFetch 的出入参不再从 handler 的类型推导',
    files: [
      'app/api/**',
      'server/**',
      'lib/**',
      'middleware/**',
      'prisma/**',
      'utils/actions/**'
    ],
    enforce: {
      kind: 'import',
      sources: [/(^|\/)types\/api\/(contract|routes\.gen)(\.[cm]?[jt]sx?)?$/]
    },
    examples: {
      file: 'server/kunInvariantExample.ts',
      bad: [
        "import type { KunApiOut } from '~/types/api/contract'",
        "import type { KunApiRouteModules } from '../../types/api/routes.gen'",
        "export type { KunJson } from '~/types/api/contract'"
      ],
      good: [
        "import type { AdminOidcClient } from '~/types/api/oidc'",
        "import { kunRoute } from '~/app/api/utils/kunRoute'"
      ]
    }
  },
  {
    id: 'inv-search-01',
    aliases: ['T42'],
    statement:
      'isMeiliEnabled 只许 server/search/failure.ts 导入 (具名或整模块命名空间都算), 要不要走索引由那里的 withMeiliEngine 决定',
    reason:
      '作品列表、标签页、会社页与关键词搜索曾各写一份 `if (isMeiliEnabled()) try { … } catch { 降级 }`, catch 不分错误类别: 请求参数被 Meilisearch 拒绝 (小数页码、带孤立代理的筛选值都是 400) 和写在 try 里的 PG 错误一律当成索引宕机, 匿名请求可以按需把搜索切到最重的 Prisma 路径, 部署漂移 (线上索引定义落后于代码) 也被同一个 catch 悄悄盖住。withMeiliEngine 只对 Meilisearch 自身的故障换引擎, 并让调用方拿到用了哪一个。本条只认静态导入, 拦的是「读开关」这一步: 不读开关、直接调索引查询再自己包 try/catch 的写法由 inv-search-02 管',
    removeWhen: 'Meilisearch 不再是可选后端 (改为必需, 或整体移除)',
    ignores: ['server/search/failure.ts'],
    enforce: {
      kind: 'import',
      // 第二条认相对路径 (lib 目录里的 ./meilisearch); npm 包 meilisearch 是裸说明符, 两条都匹配不到
      sources: [
        /(^|\/)lib\/meilisearch(\.[cm]?[jt]sx?)?$/,
        /^\.{1,2}\/(.*\/)?meilisearch(\.[cm]?[jt]sx?)?$/
      ],
      importNames: ['isMeiliEnabled', '*']
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { isMeiliEnabled } from '~/lib/meilisearch'",
        "import { getMeiliClient, isMeiliEnabled as enabled } from '../../lib/meilisearch.ts'",
        "import * as meili from '~/lib/meilisearch'",
        "import { isMeiliEnabled } from './meilisearch'"
      ],
      good: [
        "import { withMeiliEngine } from '~/server/search/failure'",
        "import { getMeiliClient } from '~/lib/meilisearch'",
        "import { Meilisearch } from 'meilisearch'",
        "import * as sdk from 'meilisearch'"
      ]
    }
  },
  {
    id: 'inv-search-02',
    aliases: ['T42'],
    statement:
      'queryGalgameIds 只许登记的调用方导入 (关键词搜索的编排与三个浏览 service), 调用写在 withMeiliEngine 的 meili 回调里',
    reason:
      '索引查询自己不看 KUN_MEILISEARCH_ENABLED (配了引擎就能查), 失败也不分类。新入口直接调它再包一层 try/catch, 就又多出一份不分错误类别的降级, 而且在关掉查询开关的部署上照样去查索引; inv-search-01 只拦得住读开关, 拦不住这种写法。本条按静态导入认, 回调里怎么用它看不到: 新增调用方时把文件加进 ignores, 照现有四处那样经 withMeiliEngine 调用, 卡片经 fetchGalgameCardsByIds 回 PG 取',
    removeWhen:
      'queryGalgameIds 改成只能经 withMeiliEngine 调到 (例如由它把查询函数传进回调)',
    // 测试要直接调它, 也要 mock 它所在的模块
    ignores: [
      'server/galgame/search.ts',
      'app/api/galgame/service.ts',
      'app/api/tag/galgame/service.ts',
      'app/api/company/galgame/service.ts',
      '**/__tests__/**'
    ],
    enforce: {
      kind: 'import',
      // 同目录的相对导入 (server/search 里写 ./query) 不认: 按文件名匹配会撞上别处的 query 模块
      sources: [/(^|\/)server\/search\/query(\.[cm]?[jt]sx?)?$/],
      importNames: ['queryGalgameIds', '*'],
      allowTypeImports: true
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { queryGalgameIds } from '~/server/search/query'",
        "import { SEARCH_QUERY_TIMEOUT_MS, queryGalgameIds as query } from '../../server/search/query.ts'",
        "import * as query from '~/server/search/query'"
      ],
      good: [
        "import { searchGalgames } from '~/server/galgame/search'",
        "import { SEARCH_QUERY_TIMEOUT_MS } from '~/server/search/query'",
        "import type { GalgameIndexQuery } from '~/server/search/query'"
      ]
    }
  },
  {
    id: 'inv-search-03',
    aliases: ['T24'],
    statement:
      'Meilisearch 的文档写 API (addDocuments* / updateDocuments* / deleteDocument* / deleteAllDocuments) 只许 server/search/sync.ts 调用, 它的低层应用器 syncPatchToSearch 也不许别处导入: 文档的增删改只经出箱的 drain, 计数只经写锁内的 applyCounts',
    reason:
      '索引是 PG 的派生副本, 它对不对取决于「最后一个写者读到的是最新状态」。曾经有四个写者: drain、对账、全量同步脚本、计数刷新, 各持各的锁或不持锁, 都是先读 PG、过几秒再写; Meilisearch 按入队顺序应用任务、没有条件写, 旧快照后写就会复活已删的游戏、覆盖新标题, 计数刷新的 PUT 还会为索引里没有的 id 建出只有计数的残缺文档。现在活索引只有 sync.ts 一个写者, 它与计数写入共用一把写锁, 对账只检测、只入箱。按成员名认 (调用、取引用、计算属性、解构), 这些名字在仓库里只指 Meilisearch SDK 的方法',
    removeWhen:
      '索引写入改由别的机制保证单写者 (例如 Meilisearch 支持按版本的条件写)',
    ignores: ['server/search/sync.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `MemberExpression[property.name=${MEILI_DOCUMENT_WRITE}]`,
        `MemberExpression[property.value=${MEILI_DOCUMENT_WRITE}]`,
        `MemberExpression > TemplateLiteral.property:has(TemplateElement[value.raw=${MEILI_DOCUMENT_WRITE}])`,
        `ObjectPattern > Property[key.name=${MEILI_DOCUMENT_WRITE}]`,
        `ObjectPattern > Property[key.value=${MEILI_DOCUMENT_WRITE}]`,
        // 在写锁外调用应用器就是第二个写者
        "ImportSpecifier[imported.name='syncPatchToSearch']",
        "MemberExpression[property.name='syncPatchToSearch']"
      ]
    },
    examples: {
      file: 'scripts/search/kunInvariantExample.ts',
      bad: [
        "import { syncPatchToSearch } from '~/server/search/sync'",
        "import * as sync from '~/server/search/sync'; export const run = () => sync.syncPatchToSearch(1)",
        'export const run = (index: any, docs: any[]) => index.addDocuments(docs).waitTask()',
        'export const run = (index: any, docs: any[]) => index.updateDocuments(docs)',
        'export const run = (index: any) => index.deleteDocuments([1, 2])',
        'export const run = (index: any) => index.deleteDocument(1)',
        'export const run = (index: any) => index.deleteAllDocuments()',
        "export const run = (index: any, docs: any[]) => index['addDocumentsInBatches'](docs, 1000)",
        'export const run = (index: any, docs: any[]) => index[`updateDocumentsInBatches`](docs)',
        'export const run = (index: any, docs: any[]) => { const { addDocuments } = index; return addDocuments(docs) }'
      ],
      good: [
        'export const run = (index: any) => index.getDocuments({ fields: ["id"] })',
        'export const run = (index: any) => index.search("kun")',
        'export const run = () => drainSearchOutbox({ budgetMs: 50000 })',
        'export const run = (tx: any) => tx.patch.deleteMany({ where: { id: 1 } })'
      ]
    }
  },
  {
    id: 'inv-search-04',
    aliases: ['T24'],
    statement:
      '服务端代码里, 建索引、改索引与 settings 的 Meilisearch API (createIndex / updateIndex / deleteIndex / swapIndexes / updateSettings / resetSettings 与逐项的 update* / reset* 设置) 只许 server/search/indexAdmin.ts 调用',
    reason:
      'settings 以前只能手工 pnpm search:init (已删, 现为 search:ensure) 下发, 部署从不调用: 一次上线带着按 releasedSort 排序的代码, 线上索引却一直没有这个可排序字段, 依赖它的查询被拒后降级到 basic 引擎; 下发了 settings 而没重写文档时查询不报错、排序却是错的。现在由 indexAdmin.ts 比对代码里声明的 settings 与线上读数, 按扩张 / 收缩分在部署的切换前后下发。别处再调这些 API, 线上定义就又有了第二个来源。按成员名认 (调用、取引用、计算属性、解构), 不认裸标识符: 客户端有同名的局部函数 resetSettings',
    removeWhen:
      '索引定义改由 Meilisearch 之外的机制下发 (例如引擎自带的声明式配置)',
    // 只管服务端代码: updateSettings / resetSettings 是常见的名字, 客户端 store 里出现它们与
    // Meilisearch 无关, 而管理密钥本来就到不了客户端
    files: ['server/**', 'scripts/**', 'lib/**', 'app/api/**', 'prisma/**'],
    ignores: ['server/search/indexAdmin.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `MemberExpression[property.name=${MEILI_INDEX_ADMIN}]`,
        `MemberExpression[property.value=${MEILI_INDEX_ADMIN}]`,
        `MemberExpression > TemplateLiteral.property:has(TemplateElement[value.raw=${MEILI_INDEX_ADMIN}])`,
        `ObjectPattern > Property[key.name=${MEILI_INDEX_ADMIN}]`,
        `ObjectPattern > Property[key.value=${MEILI_INDEX_ADMIN}]`
      ]
    },
    examples: {
      file: 'scripts/search/kunInvariantExample.ts',
      bad: [
        "export const run = (client: any) => client.createIndex('galgame', { primaryKey: 'id' })",
        'export const run = (index: any, settings: any) => index.updateSettings(settings).waitTask()',
        "export const run = (index: any) => index.updateSortableAttributes(['id'])",
        'export const run = (index: any) => index.resetSettings()',
        "export const run = (client: any) => client.deleteIndex('galgame')",
        "export const run = (client: any) => client.swapIndexes([{ indexes: ['a', 'b'] }])",
        "export const run = (client: any) => client['updateIndex']('galgame', { primaryKey: 'id' })",
        'export const run = (index: any, settings: any) => { const { updateSettings } = index; return updateSettings(settings) }'
      ],
      good: [
        'export const run = (index: any) => index.getSettings()',
        "export const run = (client: any) => client.getIndex('galgame')",
        "export const run = () => ensureSearchIndex({ mode: 'check' })",
        'export const run = (resetSettings: () => void) => resetSettings()'
      ]
    }
  },
  {
    id: 'inv-cache-01',
    aliases: ['T15'],
    statement:
      '资源族的三个失效 helper (invalidatePatchResourceDetailCache、invalidateResourceListCache、invalidateUserPendingResourceCache) 只许 server/cache/** 引用; 写路径在 kunTx 里用 recordKunChanges 报告改了哪一行、前后是什么状态, 失效哪些缓存由 server/cache/plan.ts 决定',
    reason:
      '资源的「公开 / 上架 / 待审」闸门曾在 10 多个处理器里各抄一份, 两天里被点修五次, 抄本之间留下过注释自认恒不成立的分支和过时的理由。规划器把闸门收成一份由表驱动测试覆盖的纯函数; 直接调 helper 就又多出一份闸门。按名字认 (导入、转出、成员访问、解构, 含 import() 的结果), 不按路径: 这三个名字在仓库里只指这三个函数, 而 ./cache 这类相对路径在各目录里指不同的模块。迁移脚本 (migration/、scripts/) 是一次性的批处理, 不在此列',
    removeWhen:
      '这三个 helper 不再从各自的缓存模块导出 (只由 server/cache 持有)',
    ignores: [
      'server/cache/**',
      'migration/**',
      'scripts/**',
      '**/__tests__/**'
    ],
    enforce: {
      kind: 'syntax',
      selectors: [
        `ImportSpecifier[imported.name=${RESOURCE_CACHE_HELPER}]`,
        `ExportSpecifier[local.name=${RESOURCE_CACHE_HELPER}]`,
        `MemberExpression[computed=false][property.name=${RESOURCE_CACHE_HELPER}]`,
        `MemberExpression[computed=true][property.value=${RESOURCE_CACHE_HELPER}]`,
        // 解构: 命名空间对象或 await import(...) 的结果
        `ObjectPattern > Property${keyIs(RESOURCE_CACHE_HELPER)}`
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import { invalidateResourceListCache } from '~/server/resource/cache'",
        "import { invalidatePatchResourceDetailCache } from './cache'",
        "import { invalidateUserPendingResourceCache as drop } from '../utils/pendingResourceCache'",
        "import * as cache from '~/server/resource/cache'\nvoid cache.invalidateResourceListCache()",
        "import * as cache from '~/server/resource/cache'\nvoid cache['invalidateResourceListCache']()",
        "import * as cache from '~/server/resource/cache'\nconst { invalidateResourceListCache } = cache",
        "const { invalidatePatchResourceDetailCache: drop } = await import('~/server/patch/resource/cache')",
        "export { invalidateResourceListCache } from '~/server/resource/cache'"
      ],
      good: [
        "import { recordKunChanges } from '~/server/cache/publish'",
        "import { getResourceListCacheKey } from '~/server/resource/cache'",
        "import * as cache from '~/server/resource/cache'\nvoid cache.getResourceListCacheKey"
      ]
    }
  },
  {
    id: 'inv-cache-02',
    aliases: ['T57'],
    statement:
      '缓存模块 (server/**/cache.ts、app/api/**/cache.ts 与 app/api/utils/*Cache.ts; 没迁的三个列在 ignores) 不静态导入 lib/redis (纯类型导入除外): 读穿透的 JSON 缓存经 server/cache/jsonCache.ts 的 createKunJsonCache, 版本键经 server/cache/versionScope.ts 的 kunVersionScope',
    reason:
      "「读 → 解析 → 坏值删掉 → 读故障直连不写 → 未命中回源再写或经单飞」曾在 7 个缓存里各抄一份, 约定是「新增缓存照抄 galgameListCache.ts」; 立约之后的第一个新缓存 (moyu) 就没抄全, 每加一条横切规则 (度量、日志、永不抛的失效) 都要改 7~8 处。版本键有一对互相依赖的约束: 带 TTL 就必须在缺失时铸造随机命名空间, 不带 TTL 才能回落固定的 '0'; 原先只有资源详情一处用代码表达了它, 给别的分片键只补 TTL 会让已失效的条目复活。现在两者只在 server/cache 写一次, 读与写都从同一个策略值派生。本条按文件名认, 写在别的文件里的新缓存拦不住 (moyu 就在 service.ts 里, 归 T12); 也只认静态导入, await import() 不报 (注册表的 import 类不看 ImportExpression)。没迁的三个模块列在 ignores, 迁走一个删一条",
    removeWhen:
      '缓存模块里不再有手写的 Redis 读写 (ignores 清空), 或换成别的缓存机制',
    // server 下不写 *Cache.ts 这种宽的: server/cache/jsonCache.ts 就是那个该读写 Redis 的原语。
    // pendingResourceCache.ts 按名字单列: 它是没迁的三个之一, 留在 files 里, 迁走时删掉 ignores 那一条即生效
    files: [
      'server/**/cache.ts',
      'server/resource/pendingResourceCache.ts',
      'app/api/**/cache.ts',
      'app/api/utils/*Cache.ts'
    ],
    // patch/cache.ts: 补丁详情两键等 T25 的去留结论, 收藏状态的值是「版本:0/1」不是 JSON;
    // 未读标记与作者的待审标记都不是读穿透的 JSON 列表
    ignores: [
      'server/patch/cache.ts',
      'server/message/unread/cache.ts',
      'server/resource/pendingResourceCache.ts'
    ],
    enforce: {
      kind: 'import',
      sources: [/(^|\/)lib\/redis(\.[cm]?[jt]sx?)?$/],
      allowTypeImports: true
    },
    examples: {
      file: 'app/api/kunInvariantExample/cache.ts',
      bad: [
        "import { getKv, setKv } from '~/lib/redis'",
        "import { delKv as drop } from '../../../lib/redis'",
        "import * as redis from '~/lib/redis'",
        "export { setKvIfAbsent } from '~/lib/redis.ts'",
        "import { redis, runRedisCommand } from '~/lib/redis'",
        "import { acquireKvLock } from '~/lib/redis'"
      ],
      good: [
        "import { createKunJsonCache } from '~/server/cache/jsonCache'",
        "import { readKunVersion, kunVersionScope } from '~/server/cache/versionScope'",
        "import type { RedisOptions } from '~/lib/redis'"
      ]
    }
  },
  {
    id: 'inv-list-01',
    aliases: ['T17'],
    statement:
      '组件里不得再手写列表取数的生命周期: 不新声明 *RequestIdRef 守卫, 不自己 new IntersectionObserver 做加载哨兵 (改用 hooks/useKunPagedList、useKunInfiniteList、useKunKeyedQuery, 规则在 utils/list/kunListMachine.ts); 不把服务端实体的 isLike / likeCount 复制进叶子组件的 useState (由持有列表的组件拥有, 叶子组件受控)',
    reason:
      '「只让最新请求落地、写后刷新取当前查询、越界钳制、失败即停、追加去重、删行退页或补齐」这些规则曾在 30 多个容器里各抄一份, 没有 DOM 测试只能用源码正则守拼写; 兄弟副本只抄到一部分, 缺陷就按副本数复现 (P22-02、P28-01、P29-03/05、P23-02)。复制进 useState 的点赞字段不回写列表, 重新挂载即回退成旧值, 再点一次服务端执行的是取消点赞 (D09-01)。存量的手写副本记在 eslint-suppressions.json 基线里, 迁走一个删一条',
    removeWhen:
      '列表取数换成别的机制 (例如引入 DOM 测试后改用跨挂载缓存), 或这三个 hook 被删除',
    files: ['components/**', 'app/**'],
    // 目录页的滚动高亮也用 IntersectionObserver, 与列表加载无关
    ignores: ['components/doc/TableOfContents.tsx', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      // 名字不分大小写 (requestIdRef 也算); new window.IntersectionObserver 也算; useState 的
      // 初值认 x.isLike、x?.isLike 与解构出来的 isLike, React.useState 也算
      selectors: [
        'VariableDeclarator[id.name=/requestidref$/i]',
        "NewExpression:matches([callee.name='IntersectionObserver'], [callee.property.name='IntersectionObserver'])",
        `${USE_STATE_CALL} > MemberExpression.arguments[property.name=${LIKE_FIELD}]`,
        `${USE_STATE_CALL} > ChainExpression.arguments > MemberExpression[property.name=${LIKE_FIELD}]`,
        `${USE_STATE_CALL} > Identifier.arguments[name=${LIKE_FIELD}]`
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        'export const C = () => { const latestFetchRequestIdRef = useRef(0); return latestFetchRequestIdRef }',
        'export const C = () => { const latestSearchRequestIdRef = useRef(0); return latestSearchRequestIdRef }',
        'export const C = () => { useEffect(() => { const o = new IntersectionObserver(() => {}); return () => o.disconnect() }, []) }',
        'export const C = () => { const requestIdRef = useRef(0); return requestIdRef }',
        'export const C = () => { useEffect(() => { const o = new window.IntersectionObserver(() => {}); return () => o.disconnect() }, []) }',
        'export const C = ({ resource }) => { const [liked] = useState(resource.isLike); return liked }',
        'export const C = ({ rating }) => { const [count] = useState(rating.likeCount); return count }',
        'export const C = ({ resource }) => { const [liked] = useState(resource?.isLike); return liked }',
        'export const C = ({ resource }) => { const [liked] = React.useState(resource.isLike); return liked }',
        'export const C = ({ isLike }) => { const [liked] = useState(isLike); return liked }'
      ],
      good: [
        'export const C = () => useKunPagedList({ query: { page: 1, limit: 30 }, getId: (item) => item.id, fetchPage })',
        'export const C = () => { const scrolledRatingIdRef = useRef(null); return scrolledRatingIdRef }',
        'export const C = ({ isLike }) => { const [loading] = useState(false); return isLike && loading }',
        'export const C = ({ resource }) => resource.likeCount',
        'export const C = ({ isLike }) => { const [liked, setLiked] = useState(false); return isLike || liked || setLiked }'
      ]
    }
  },
  {
    id: 'inv-identity-02',
    aliases: ['T18'],
    statement:
      'server/identity/** 之外, user 表的读查询 (findFirst / findUnique / findMany / count 等) 与按唯一键定位一行的 update / upsert / delete 不得按 name 或 email 精确匹配 (值不是 contains / startsWith / endsWith 的模糊搜索); 改调 server/identity/lookup.ts',
    reason:
      '同一批 9 个路由 4 个月里被点修 5 次, 每次只修一份副本。精确匹配找人或查重的口径 (lower(列) = lower(输入)、走 lower() 唯一索引、排除自身、按种类只查一列) 只写在 lookup 一处, 与库里的 lower() 唯一索引 (迁移 0018) 是同一个判定。路由里再写一条 findUnique({ where: { email } }) 就是第三种口径: 改邮箱与管理端改号曾用大小写敏感的精确匹配, 放行别人邮箱的大小写变体。模糊搜索 (@ 提及、后台按名搜索) 不在此列。只认 <x>.user.<method>(...) 的行内 where 顶层与 AND / OR / NOT 里的条件; 把 where 先放进变量、展开或解构 delegate 看不到; 原生 SQL 也看不到',
    removeWhen: 'user 表不再以 name / email 作登录标识符',
    // email-notice/disable 按退订令牌里存的原值回查, 不是用户输入; migrateReservedUsernames
    // 是人工执行的一次性改名脚本, 按存量原值精确定位
    ignores: [
      'server/identity/**',
      '**/__tests__/**',
      'app/api/auth/email-notice/disable/route.ts',
      'scripts/migrateReservedUsernames.ts'
    ],
    enforce: {
      kind: 'syntax',
      // 值不是对象 (字面量、变量、简写、函数调用) 即精确匹配; 是对象时看操作名
      selectors: USER_WHERE_IDENTIFIERS.flatMap((identifier) => [
        `${identifier}:not([value.type='ObjectExpression'])`,
        `${identifier} > ObjectExpression > Property${keyIs('/^(equals|in)$/')}`
      ])
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const run = (prisma: any, email: string) => prisma.user.findUnique({ where: { email }, select: { id: true } })',
        "export const run = (prisma: any, name: string) => prisma.user.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, id: { not: 1 } } })",
        'export const run = (tx: any, v: string) => tx.user.findFirst({ where: { OR: [{ email: v }, { name: v }] } })',
        "export const run = (ctx: any) => ctx.tx.user.count({ where: { 'email': 'a@b.c' } })",
        'export const run = (prisma: any, names: string[]) => prisma.user.findMany({ where: { name: { in: names } } })',
        "export const run = (prisma: any, e: string) => prisma.user.update({ where: { email: e }, data: { name: 'x' } })",
        'export const run = (prisma: any, v: string) => prisma.user.delete({ where: { name: v } })',
        'export const run = (prisma: any, v: string) => prisma.user.findFirst({ where: { NOT: { id: 1 }, AND: [{ OR: [{ email: v }] }] } })'
      ],
      good: [
        "export const run = (prisma: any, q: string) => prisma.user.findMany({ where: { name: { contains: q, mode: 'insensitive' } } })",
        'export const run = (prisma: any) => prisma.user.findUnique({ where: { id: 1 }, select: { name: true, email: true } })',
        "export const run = (prisma: any) => prisma.patch_tag.findFirst({ where: { name: 'x' } })",
        "export const run = (tx: any) => tx.user.updateMany({ where: { id: 1, email: 'a' }, data: { name: 'b' } })",
        "export const run = (prisma: any) => prisma.user.findMany({ where: { patch: { some: { name: 'x' } } } })",
        "export const run = () => isEmailTaken('a@b.c', { exceptUid: null })"
      ]
    }
  },
  {
    id: 'inv-value-01',
    aliases: ['T27'],
    statement:
      '数值入参不直接写 z.coerce.number, 改用 validations/primitives.ts 的 kunId / kunPage / kunLimit / kunInt, 确实要小数的用 kunNumber',
    reason:
      'z.coerce.number 默认放行小数, 而 Prisma 把 Int 字段上的 5.5 静默截成 5: 守卫、Redis 键与 raw SQL 的 ::int 拿的是原值, 落库的是截断值 (小数 uid 绕过「不能关注自己」「请勿删除自己」)。158 条手写链里只有 9 条带 .int(), 每次点修都没有传播到同文件的下一行。原语把整数性、int4 上界与中文文案放在一处。认 <任意命名空间>.coerce.number 与 coerce.number (调用或取出来都算, 计算键也算) 以及从 coerce 里解构出 number; 先把 z.coerce 存进别名变量再取 .number 看不到',
    removeWhen: 'zod 的 coerce.number 默认拒绝小数, 或入参不再经 zod 校验',
    ignores: ['validations/primitives.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `MemberExpression:matches([computed=false][property.name='number'], [property.value='number']):matches(${COERCE_OBJECT})`,
        `VariableDeclarator:matches(${COERCE_INIT}) > ObjectPattern > Property${keyIs("'number'")}`
      ]
    },
    examples: {
      file: 'validations/kunInvariantExample.ts',
      bad: [
        "import * as z from 'zod'\nexport const s = z.object({ id: z.coerce.number().min(1).max(9999999) })",
        "import * as z from 'zod'\nexport const s = z.coerce.number<number>({ message: 'x' }).int()",
        "import * as z from 'zod'\nconst make = z.coerce.number\nexport const s = make()",
        "import * as zod from 'zod'\nexport const s = zod.coerce.number()",
        "import * as z from 'zod'\nexport const s = z.coerce['number']()",
        "import * as z from 'zod'\nexport const s = z['coerce'].number()",
        "import { coerce } from 'zod'\nexport const s = coerce.number()",
        "import * as z from 'zod'\nconst { number } = z.coerce\nexport const s = number()"
      ],
      good: [
        "import * as z from 'zod'\nimport { kunId } from './primitives'\nexport const s = z.object({ id: kunId('评论 ID') })",
        "import * as z from 'zod'\nexport const s = z.coerce.boolean()",
        "import * as z from 'zod'\nexport const s = z.number().int()",
        "import * as z from 'zod'\nconst { boolean } = z.coerce\nexport const s = boolean()",
        'export const n = (x: { coerce: { numbers: () => number } }) => x.coerce.numbers()'
      ]
    }
  },
  {
    id: 'inv-status-01',
    aliases: ['T29'],
    statement:
      'status 不写一位数的数字字面量 (对象键 status 的值、status 过滤条件里的值、与 .status 的相等比较、SQL 文本里的 status 比较): 评论、评价、资源用 constants/contentStatus.ts 的常量与 contentPhase, 判能否看、能否操作用 utils/content/policy.ts 与 server/content/visibility.ts; 别的表 (举报、用户、站内信) 的 status 还没有常量 (创作者申请与反馈 T43 起是文本列), 存量记在 eslint-suppressions.json 基线里, 只减不增',
    reason:
      '三张内容表的 status 是无约束 Int, 编码按表错位 (评论 / 评价 1 待审 2 隐藏, 资源 1 隐藏 2 待初审 3 待审)。裸数字之上的规则曾在 12 个闸门、3 个可见性构造器和 13 个组件里各抄一份: 810ff0a8 新增资源 3 时靠对抗审查才找出 4 处旧判断, 还漏了发布弹窗一处 (P26-04); 兄弟路径各少一道判断的点修出过 5 次。认不出值从变量传进来的写法 (那几处已改用迁移表)',
    removeWhen:
      'status 改成 PG / Prisma enum 或 text 列, 或内容状态拆成独立的审核列与可见性列',
    // lint/ 自己的样例串会被 strings 命中
    ignores: ['constants/contentStatus.ts', 'lint/**', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `Property${keyIs("'status'")} > Literal.value[raw=/^[0-9]$/]`,
        // 三元的分支值, 嵌套的三元也算 (status: a ? 2 : b ? 3 : 0)
        `Property${keyIs("'status'")} > ConditionalExpression :matches(Literal.consequent, Literal.alternate)[raw=/^[0-9]$/]`,
        `Property${keyIs("'status'")} > ObjectExpression > Property > Literal.value[raw=/^[0-9]$/]`,
        `Property${keyIs("'status'")} > ObjectExpression > Property > ArrayExpression > Literal[raw=/^[0-9]$/]`,
        "BinaryExpression[operator=/^[!=]==?$/]:matches([left.property.name='status'], [left.expression.property.name='status']) > Literal.right[raw=/^[0-9]$/]",
        "BinaryExpression[operator=/^[!=]==?$/]:matches([right.property.name='status'], [right.expression.property.name='status']) > Literal.left[raw=/^[0-9]$/]"
      ],
      strings: [/\bstatus\s*(=|<>|!=|\bIN\b)\s*\(?\s*[0-9]\b/i]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const w = { status: 0 }',
        'export const w = { patch_id: 1, status: { in: [0, 1] } }',
        'export const w = { status: { not: 2 } }',
        'export const d = (intercept: boolean) => ({ status: intercept ? 1 : 0 })',
        'export const d = (a: boolean, b: boolean) => ({ status: a ? RESOURCE_STATUS.awaitingApproval : b ? 3 : RESOURCE_STATUS.public })',
        'export const f = (r: { status: number }) => r.status === 1',
        'export const f = (r: { status: number }) => 2 !== r.status',
        'export const f = (r?: { status: number }) => r?.status === 3',
        'export const q = `SELECT id FROM patch_comment WHERE status = 0`',
        'export const q = `WHERE status IN (0, 1) AND user_id = ${1}`'
      ],
      good: [
        "import { COMMENT_STATUS } from '~/constants/contentStatus'\nexport const w = { status: COMMENT_STATUS.public }",
        "import { contentPhase, isPendingPhase } from '~/constants/contentStatus'\nexport const f = (r: { status: number }) => isPendingPhase(contentPhase('resource', r.status))",
        "export const s = { status: 'pending' }",
        'export const f = (r: Response) => r.status === 401',
        'export const init = { status: 502 }',
        'export const w = { avatar_status: 0 }'
      ]
    }
  },
  {
    id: 'inv-points-01',
    aliases: ['T30'],
    statement:
      'user.moemoepoint 只由 server/points/account.ts 写: 模块外写入调用 (update / updateMany / upsert / create 及嵌套写) 的写入体里不得出现 moemoepoint 键, applyKunCredentialChange 的写入体也不得带它, 原生 SQL 不得在 SET 或 INSERT 列清单里写它; 发放、扣费、收回与后台调分都调 server/points 的函数, 数值取自 constants/points.ts',
    reason:
      '扣费必须把余额守卫写进条件更新的 WHERE (CAS), 只做增量不写绝对值, 与改名 / 签到标记写在同一条语句里。这套纪律原先只在注释与记忆文件里, 新写者生来就违反它: 私聊扣费 9a266466 上线时是事务外读加裸 decrement, 后台调分 0b7afaac 是按列表快照整值覆盖。user 表写入体是变量或带展开的写法由 inv-auth-04 拦, 经展开带进 applyKunCredentialChange 的由它写入体的类型 (moemoepoint?: never) 拦; 看不到的: 解构出 delegate 或用计算属性取方法再调、拼接出来的 SQL 字符串、.tsx 文件',
    removeWhen: '余额改由流水派生 (触发器或视图), 应用层不再写余额列',
    files: [
      'app/**/*.ts',
      'server/**/*.ts',
      'lib/**/*.ts',
      'utils/**/*.ts',
      'scripts/**/*.ts'
    ],
    ignores: ['server/points/**', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `${POINT_PAYLOAD} ${POINT_KEY}:not(${POINT_PAYLOAD} Property${keyIs("'where'")} *)`,
        `CallExpression[callee.name='applyKunCredentialChange'] ${POINT_KEY}`
      ],
      strings: [new RegExp(SET_POINTS, 'i'), new RegExp(INSERT_POINTS, 'i')]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { moemoepoint: { increment: 3 } } })',
        'export const run = (tx: any) => tx.user.updateMany({ where: { id: 1, moemoepoint: { gte: 20 } }, data: { moemoepoint: { decrement: 10 } } })',
        "export const run = (prisma: any) => prisma.user.create({ data: { name: 'x', moemoepoint: 100 } })",
        "export const run = (prisma: any) => prisma.user.upsert({ where: { id: 1 }, create: { name: 'x' }, update: { moemoepoint: 0 } })",
        'export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { user: { update: { moemoepoint: { increment: 1 } } } } })',
        "export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { ['moemoepoint']: 5 } })",
        'export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { [`moemoepoint`]: 5 } })',
        "export const run = (tx: any) => applyKunCredentialChange(tx, { uid: 1, event: 'admin-edited', data: { status: 2, moemoepoint: 5 } })",
        'export const run = (tx: any, n: number, id: number) => tx.$executeRaw`UPDATE "user" SET moemoepoint = moemoepoint + ${n} WHERE id = ${id}`',
        'export const run = (tx: any, n: string, id: number) => tx.$executeRawUnsafe(\'update "user" set name = $1, moemoepoint = 0 where id = $2\', n, id)',
        'export const run = (tx: any, n: string) => tx.$executeRaw`INSERT INTO "user" (name, moemoepoint) VALUES (${n}, 100)`'
      ],
      good: [
        'export const run = (prisma: any) => prisma.user.findUnique({ where: { id: 1 }, select: { moemoepoint: true } })',
        'export const run = (prisma: any) => prisma.user.findMany({ where: { moemoepoint: { gte: 20 } } })',
        "export const run = (tx: any) => tx.user.updateMany({ where: { id: 1, moemoepoint: { gte: 20 } }, data: { name: 'x' } })",
        "export const run = (tx: any) => tx.patch.update({ where: { id: 1 }, data: { user: { update: { where: { moemoepoint: { gte: 1 } }, data: { name: 'x' } } } } })",
        "export const run = (tx: any) => creditPoints(tx, 1, 'like_received')",
        'export const run = (tx: any, id: number) => tx.$queryRaw`SELECT moemoepoint FROM "user" WHERE id = ${id}`',
        'export const run = (tx: any, n: string) => tx.$executeRaw`UPDATE "user" SET name = ${n} WHERE moemoepoint >= 20`',
        "export const message = '萌萌点不足, 请先签到再重设 moemoepoint'"
      ]
    }
  },
  {
    id: 'inv-points-02',
    statement:
      '萌萌点流水 (point_ledger 表) 只由 server/points/account.ts 写: 别处不调它的写方法、不把 delegate 取出来另用、不经 user 的关系嵌套写它、不在原生 SQL 里写它; 改余额连同记流水一律调 server/points 的函数, 期初结转只出自迁移 0032',
    reason:
      '流水靠「每次改 user.moemoepoint 都在同一个事务里记一行 (取消点赞可以改为删掉近期那行等值的加分)」才对得上余额 (moemoepoint = SUM(delta), 由 0032 的期初结转建立): 别处补记、改 delta 或删行, 核对就永久失配, 而且没有任何报错。inv-points-01 按写入体里的 moemoepoint 键认, 流水的写入里没有这个键, 拦不住, 所以照 inv-audit-01 按表归属。全仓执法 (components 下也有服务端组件, scripts 与 migration 下的一次性脚本同样连着库); db/migrations 下的 .sql 不经 ESLint。看不到的: 经函数参数传走之后再调的 delegate、写入体是变量或带展开的嵌套写、拼接出来的 SQL 字符串',
    removeWhen:
      '余额与流水的一致改由数据库保证 (例如触发器随余额写流水), 应用层写不写流水不再影响核对',
    // 测试要直接往表里摆数据、清数据, 也常断言 point_ledger.createMany 的入参; 本文件要在说明与样例里写出表名
    ignores: ['server/points/**', '**/__tests__/**', 'lint/**'],
    enforce: {
      kind: 'syntax',
      selectors: ownedTableDelegateUse('point_ledger'),
      strings: [ownedTableRawWrite('point_ledger')]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "export const run = (tx: any) => tx.point_ledger.create({ data: { user_id: 1, delta: 3, reason: 'check_in' } })",
        'export const run = (prisma: any) =>\n  prisma.point_ledger\n    .createMany({ data: [] })',
        'export const run = (tx: any) => tx.point_ledger.createManyAndReturn({ data: [] })',
        'export const run = (tx: any) => tx.point_ledger.update({ where: { id: 1 }, data: { delta: 5 } })',
        'export const run = (tx: any) => tx.point_ledger.updateMany({ where: { user_id: 1 }, data: { delta: 0 } })',
        "export const run = (tx: any) => tx.point_ledger.upsert({ where: { id: 1 }, create: { user_id: 1, delta: 1, reason: 'check_in' }, update: {} })",
        'export const run = (tx: any) => tx.point_ledger.delete({ where: { id: 1 } })',
        'export const run = (tx: any) => tx.point_ledger.deleteMany({ where: { user_id: 1 } })',
        'export const run = (tx: any) => tx?.point_ledger.createMany({ data: [] })',
        'export const run = (tx: any) => { const ledger = tx.point_ledger; return ledger.createMany({ data: [] }) }',
        "export const run = (tx: any) => tx['point_ledger'].createMany({ data: [] })",
        'export const run = (tx: any) => tx[`point_ledger`].createMany({ data: [] })',
        'export const run = (tx: any) => { const { point_ledger } = tx; return point_ledger.createMany({ data: [] }) }',
        "export const run = (tx: any) => tx.point_ledger['createMany']({ data: [] })",
        'export const run = (tx: any) => record(tx.point_ledger)',
        "export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { point_ledger: { create: { delta: 3, reason: 'check_in' } } } })",
        'export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { point_ledger: { deleteMany: {} } } })',
        'export const run = (tx: any) => tx.user.update({ where: { id: 2 }, data: { point_ledger: { connect: { id: 1 } } } })',
        "export const run = (tx: any) => tx.user.create({ data: { name: 'a', point_ledger: { createMany: { data: [] } } } })",
        'export const run = (tx: any, uid: number) => tx.$executeRaw`INSERT INTO "point_ledger" ("user_id", "delta", "reason") VALUES (${uid}, 3, \'check_in\')`',
        "export const run = (tx: any) => tx.$executeRawUnsafe('update point_ledger set delta = 0 where user_id = $1', 1)",
        'export const run = (tx: any, uid: number) => tx.$executeRaw`DELETE FROM public.point_ledger WHERE user_id = ${uid}`',
        'export const run = (tx: any) => tx.$executeRaw`TRUNCATE TABLE point_ledger`'
      ],
      good: [
        "export const run = (tx: any) => creditPoints(tx, 1, 'like_received')",
        "export const run = (prisma: any, uid: number) => prisma.point_ledger.findMany({ where: { user_id: uid }, orderBy: { id: 'desc' }, take: 20 })",
        'export const run = (prisma: any, uid: number) => prisma.point_ledger.count({ where: { user_id: uid } })',
        "export const run = (prisma: any) => prisma.point_ledger.groupBy({ by: ['reason'], _sum: { delta: true } })",
        'export const run = (tx: any, uid: number) => tx.$queryRaw`SELECT SUM(delta) FROM point_ledger WHERE user_id = ${uid}`',
        'export const run = (tx: any) => tx.$executeRaw`INSERT INTO point_ledger_snapshot SELECT * FROM point_ledger`',
        "export type LedgerDb = Pick<KunTx, 'point_ledger'>",
        "export const run = (prisma: any) => prisma.user.findMany({ include: { point_ledger: { orderBy: { id: 'desc' }, take: 5 } } })",
        "export const run = (prisma: any) => prisma.user.findMany({ where: { point_ledger: { some: { reason: 'carry_over' } } }, select: { _count: { select: { point_ledger: true } } } })",
        'export const count = (user: any) => user._count.point_ledger',
        'export const sum = (user: any) => { let total = 0; for (const entry of user.point_ledger) total += entry.delta; return total }',
        "export const references = { 'point_ledger.user_id': 'cascade' }",
        "export const message = '流水写入失败, 请稍后重试 (point_ledger)'"
      ]
    }
  },
  {
    id: 'inv-audit-01',
    aliases: ['T58'],
    statement:
      '管理审计 (admin_log 表) 只由 server/audit/adminAudit.ts 写: 别处不调它的写方法、不把 delegate 取出来另用、不经 user 的关系嵌套写它、不在原生 SQL 里写它, 留痕一律调 recordAdminAudit (没有会话的写者调 recordSystemAudit); 调用处直接 await, 不挂 .catch、不写 void、不放进 ctx.afterCommit / onRollback / after(), 导入时不改名',
    reason:
      '要不要截断、记在谁名下、类型标签写什么原先由每个写入点各定一次: #5 一次修了 4 处超长把业务事务回滚的溢出, 整行 user (含密码散列、TOTP 种子、备份码) 被序列化进过日志 (ef7c9f41 之前), 操作者的名字只在正文的自由文本里, 账号一删就认不出是谁。文本约定执行不了: 批量审核那处写成 prisma.admin_log 换行再 .create, 按 admin_log.create 检索的评审两次数漏。吞掉写入失败等于这次特权操作不留痕, 所以调用处必须直接 await, 也不能放进失败只记一行日志的提交后回调; 唯一的例外是「重试会把不可逆的外部效果再做一遍」的入口, 用带原因的行内 disable 登记。看不到的: 经函数参数传走之后再调的 delegate、写入体是变量或带展开的嵌套写、拼接出来的 SQL 字符串、包在 try / catch 或自己的 async 函数里再吞掉的失败',
    removeWhen:
      '管理审计不再由应用层写入 (例如改由数据库触发器或独立的审计服务记录)',
    files: [
      'app/**/*.ts',
      'app/**/*.tsx',
      'server/**/*.ts',
      'lib/**/*.ts',
      'utils/**/*.ts',
      'scripts/**/*.ts'
    ],
    // 测试要直接往表里摆数据、清数据, 也常断言 admin_log.create 的入参
    ignores: ['server/audit/adminAudit.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        ...ownedTableDelegateUse('admin_log'),
        `${AUDIT_ENTRY_CALL}:not(AwaitExpression > CallExpression)`,
        `${AUDIT_DEFERRED} ${AUDIT_ENTRY_CALL}`,
        `ImportSpecifier[imported.name=${AUDIT_ENTRY_NAME}][local.name!=${AUDIT_ENTRY_NAME}]`
      ],
      strings: [ownedTableRawWrite('admin_log')]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "export const run = (tx: any) => tx.admin_log.create({ data: { type: 'update', content: 'x' } })",
        "export const run = (prisma: any) =>\n  prisma.admin_log\n    .create({ data: { type: 'update', content: 'x' } })",
        'export const run = (tx: any) => tx.admin_log.createMany({ data: [] })',
        "export const run = (tx: any) => tx.admin_log.updateMany({ where: { id: 1 }, data: { content: 'x' } })",
        'export const run = (tx: any) => tx.admin_log.deleteMany({ where: { user_id: 1 } })',
        "export const run = (tx: any) => tx?.admin_log.create({ data: { type: 'update', content: 'x' } })",
        "export const run = (tx: any) => { const log = tx.admin_log; return log.create({ data: { type: 'update', content: 'x' } }) }",
        "export const run = (tx: any) => tx['admin_log'].create({ data: { type: 'update', content: 'x' } })",
        "export const run = (tx: any) => tx[`admin_log`].create({ data: { type: 'update', content: 'x' } })",
        "export const run = (tx: any) => { const { admin_log } = tx; return admin_log.create({ data: { type: 'update', content: 'x' } }) }",
        "export const run = (tx: any) => tx.admin_log['create']({ data: { type: 'update', content: 'x' } })",
        "export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { admin_log: { create: { type: 'update', content: 'x' } } } })",
        'export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { admin_log: { deleteMany: {} } } })',
        'export const run = (tx: any) => tx.user.update({ where: { id: 1 }, data: { admin_log: { set: [] } } })',
        "export const run = (tx: any) => tx.user.create({ data: { name: 'a', admin_log: { createMany: { data: [] } } } })",
        'export const run = (tx: any, c: string) => tx.$executeRaw`INSERT INTO "admin_log" (type, content) VALUES (\'update\', ${c})`',
        "export const run = (tx: any) => tx.$executeRawUnsafe('delete from admin_log where user_id = $1', 1)",
        'export const run = (tx: any) => tx.$executeRaw`TRUNCATE TABLE admin_log RESTART IDENTITY`',
        "export const run = async (prisma: any, actor: any) => { await recordAdminAudit(prisma, actor, { action: 'user.update', summary: 'x' }).catch(() => undefined) }",
        "export const run = (prisma: any, actor: any) => { void recordAdminAudit(prisma, actor, { action: 'user.update', summary: 'x' }) }",
        "export const run = (tx: any, actor: any) => recordAdminAudit(tx, actor, { action: 'user.update', summary: 'x' })",
        "export const run = async (tx: any, actor: any) => { await Promise.allSettled([recordAdminAudit(tx, actor, { action: 'user.update', summary: 'x' })]) }",
        "export const run = (tx: any) => { void recordSystemAudit(tx, null, { action: 'mail_campaign.finish', summary: 'x' }) }",
        "export const run = (ctx: any, prisma: any, actor: any) => ctx.afterCommit('audit', async () => { await recordAdminAudit(prisma, actor, { action: 'user.update', summary: 'x' }) })",
        "export const run = (prisma: any, actor: any) => after(async () => { await recordAdminAudit(prisma, actor, { action: 'user.update', summary: 'x' }) })",
        "export const run = (audit: any, prisma: any, actor: any) => { void audit.recordAdminAudit(prisma, actor, { action: 'user.update', summary: 'x' }) }",
        "import { recordAdminAudit as rec } from '~/server/audit/adminAudit'\nexport const run = (prisma: any, actor: any) => { void rec(prisma, actor, { action: 'user.update', summary: 'x' }) }"
      ],
      good: [
        "export const run = async (tx: any, actor: any) => { await recordAdminAudit(tx, actor, { action: 'user.update', summary: 'x' }) }",
        "export const run = async (tx: any) => { await recordSystemAudit(tx, null, { action: 'mail_campaign.finish', summary: 'x' }) }",
        "export const run = async (audit: any, tx: any, actor: any) => { await audit.recordAdminAudit(tx, actor, { action: 'user.update', summary: 'x' }) }",
        "export const run = (ctx: any, actor: any) => kunTx('x', async ({ tx }: any) => { await recordAdminAudit(tx, actor, { action: 'user.update', summary: 'x' }); ctx.afterCommit('cache', () => invalidate()) })",
        "export const run = (prisma: any) => prisma.admin_log.findMany({ take: 10, orderBy: { created: 'desc' } })",
        'export const run = (prisma: any) => prisma.admin_log.count()',
        'export const run = (tx: any, id: number) => tx.$queryRaw`SELECT id FROM admin_log WHERE user_id = ${id}`',
        "export type AuditDb = Pick<KunTx, 'admin_log'>",
        'export const run = (prisma: any) => prisma.user.findMany({ include: { admin_log: true } })',
        "export const run = (prisma: any) => prisma.user.findMany({ where: { admin_log: { some: { type: 'delete' } } }, select: { admin_log: { select: { id: true }, take: 3 }, _count: { select: { admin_log: true } } } })",
        'export const count = (user: any) => user._count.admin_log',
        'export const ids = (user: any) => { const out = []; for (const log of user.admin_log) { out.push(log.id) } return out }',
        "export const message = '管理日志写入失败, 请稍后重试 (admin_log)'"
      ]
    }
  },
  {
    id: 'inv-body-01',
    aliases: ['T32'],
    statement:
      '请求体只经 lib/http/readBody.ts 的 kunReadBody 按预算读: Route Handler 在 kunRoute 的 input 旁写 maxBytes (取值在 constants/bodyBudget.ts, JSON 不写取默认 1 MiB); 不写 input、在 handler 里自己解析的入口给 kunParsePostBody / kunParsePutBody 传 { maxBytes } (不传取默认), 要原始字节的直接调 kunReadBody。不在别处调 req / request 的 json() / formData() / arrayBuffer() / text() / blob(), 也不读或解构它们的 body',
    reason:
      '这几个成员都要把整段请求体收进内存才返回, 不设上限。仓库里原先唯一起作用的上限是 Next 为 proxy 克隆请求体时的 10 MiB 截断 (handler 运行之前整段已经收完): 它只管命中 matcher 的路由, 而且是截断不是拒绝 (两张封面合计超过 10 MiB 时 formData() 抛 TypeError 成 500); matcher 之外的 OIDC 桥在 oidc-provider 自己的 56 KiB 上限之前就整段读完。上限由此成了「CSRF 放在哪里」的副产品, 98d2c7d6 的点修同时种下了两边的缺陷。按变量名认 (外加 as / 非空断言与 ctx.req): 换了名字的 Request、先 clone() 再读、在参数里直接解构 ({ body }: Request)、赋值解构的看不到',
    removeWhen:
      'Next 对 Route Handler 的请求体提供按入口声明、超限即拒绝的上限, 或入口不再自己读请求体',
    ignores: ['lib/http/readBody.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `MemberExpression${BODY_OWNER}:matches([computed=false][property.name=${BODY_MEMBERS}], [property.value=${BODY_MEMBERS}])`,
        `VariableDeclarator[init.name=${BODY_READER}] > ObjectPattern > Property${keyIs(BODY_MEMBERS)}`
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample/route.ts',
      bad: [
        'export const POST = async (req: Request) => Response.json(await req.json())',
        'export const run = (request: Request) => request.formData()',
        'export const run = (req: Request) => req.arrayBuffer()',
        'export const run = (req: Request) => req.text()',
        "export const run = (req: Request) => req['blob']()",
        'export const run = (req: Request) => req.body?.getReader()',
        'export const run = (req: Request) => { const { body } = req; return body }',
        'export const run = (req: Request) => req.json.bind(req)',
        'export const run = (req: unknown) => (req as Request).json()',
        'export const run = (req?: Request) => req!.formData()',
        'export const run = (ctx: { req: Request }) => ctx.req.json()'
      ],
      good: [
        "import { kunReadBody } from '~/lib/http/readBody'\nexport const run = (req: Request) => kunReadBody(req, 16 * 1024)",
        'export const run = async (res: Response) => res.json()',
        'export const run = (blob: Blob) => new Response(blob).arrayBuffer()',
        "export const run = (req: Request) => req.headers.get('content-length')",
        'export const run = (req: Request) => req.bodyUsed',
        'export const run = (ctx: { request: { body: unknown } }) => ctx.request.body',
        'export const run = (req: Request) => { const { headers } = req; return headers }',
        'export const run = (bridge: { req: { push: (v: null) => void } }) => bridge.req.push(null)'
      ]
    }
  },
  {
    id: 'inv-outbound-01',
    aliases: ['T56'],
    statement:
      "服务端出站 HTTP 只经 lib/http/kunOutboundFetch.ts 的 kunOutboundFetch (每次都带超时, 不给就取默认 10 秒, 调用方的 signal 与超时合并); 服务端代码里不直接调全局 fetch, 也不把它取下来另用。带 'use client' 指令的文件在浏览器里跑, 不归本条管",
    reason:
      '超时原先由每个调用点各自声明: 按路由列清单补超时时漏了第二个 Bangumi 调用点 (没有超时、挂住的请求占着连接直到对端断开), 收口发信时漏了第四份手写副本。逐点补的做法已经漏过两次, 下一个新增的出站调用照样会漏。按名字认 fetch 这个标识符 (调用、当值传走、本地重新声明)、globalThis / global / self 上的 fetch 成员与从它们解构出来的 fetch; 只在类型里出现的 (typeof fetch、typeof globalThis.fetch) 不算, Reflect.get 这类反射写法看不到',
    removeWhen:
      '运行时为全局 fetch 提供进程级的默认超时, 或服务端不再发出站 HTTP',
    // app 下的页面与布局默认是 Server Component, 带 'use client' 的由选择器前缀排除
    files: [
      'app/**',
      'server/**',
      'lib/**',
      'middleware/**',
      'utils/actions/**',
      'prisma/**',
      'instrumentation.ts',
      'proxy.ts'
    ],
    ignores: ['lib/http/kunOutboundFetch.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `${SERVER_PROGRAM} Identifier[name='fetch']:not(MemberExpression[computed=false] > Identifier.property, Property[computed=false] > Identifier.key, MethodDefinition > Identifier.key, PropertyDefinition > Identifier.key, TSPropertySignature > Identifier.key, TSMethodSignature > Identifier.key, TSTypeQuery > Identifier, TSQualifiedName > Identifier.right)`,
        `${SERVER_PROGRAM} MemberExpression[object.name=${GLOBAL_OBJECT}]:matches([computed=false][property.name='fetch'], [computed=true][property.value='fetch'], [computed=true][property.quasis.0.value.cooked='fetch'])`,
        `${SERVER_PROGRAM} VariableDeclarator[init.name=${GLOBAL_OBJECT}] > ObjectPattern > Property${keyOrTemplateIs("'fetch'")}`
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "export const run = () => fetch('https://example.test')",
        'export const run = async (url: string) => { const res = await fetch(url, { signal: AbortSignal.timeout(1000) }); return res.ok }',
        "export const run = () => globalThis.fetch('https://example.test')",
        "export const run = () => globalThis['fetch']('https://example.test')",
        'export const impl = fetch',
        'export const deps = { request: fetch }',
        'export const deps = { fetch }',
        "export const run = () => globalThis[`fetch`]('https://example.test')",
        "const { fetch: request } = globalThis\nexport const run = () => request('https://example.test')"
      ],
      good: [
        "import { kunOutboundFetch } from '~/lib/http/kunOutboundFetch'\nexport const run = () => kunOutboundFetch('https://example.test', { timeoutMs: 3000 })",
        "export const run = (client: { fetch: (u: string) => void }) => client.fetch('x')",
        'export type Init = Parameters<typeof fetch>[1]',
        'export type Init = Parameters<typeof globalThis.fetch>[1]',
        "'use client'\nexport const run = () => fetch('/api/x')",
        "export const meta = { fetch: 'lazy' }",
        "export const run = () => getVndbSnapshot('v1')"
      ]
    }
  },
  {
    id: 'inv-image-01',
    aliases: ['T34'],
    statement:
      'sharp 只许 server/image/ 导入 (静态、动态 import 与 require 都算, 纯类型导入除外), 上传图片经 pipeline.ts 的 admitImage → encodeVariants',
    reason:
      '像素前置、格式白名单、有界编码槽和逐变体体积上限曾是「加/改任何 sharp() 解码入口时逐条对照」的人工规则, 漏过入口: 像素守卫先只加在建游戏一处, 两天后才补上图床和头像, 头像小图一直没有体积上限。现在 encodeVariants 只收 admitImage 产出的 AdmittedImage, 但在别处直接 sharp(buffer) 就绕开了这一切; 服务端自产图片的转码走 transcode.ts',
    removeWhen: '服务端不再用 sharp 解码图片',
    // instrumentation.ts 只设 sharp.concurrency(1); 测试要用 sharp 造夹具、读产物
    ignores: ['server/image/**', 'instrumentation.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        // 全部成员都带 type 的行内写法与整句 import type 一样会被整句擦除, 不报
        "ImportDeclaration[source.value='sharp'][importKind!='type'][specifiers.length=0]",
        "ImportDeclaration[source.value='sharp'][importKind!='type'] > :matches(ImportDefaultSpecifier, ImportNamespaceSpecifier, ImportSpecifier[importKind!='type'])",
        "ImportExpression[source.value='sharp']",
        "ImportExpression[source.type='TemplateLiteral'][source.expressions.length=0][source.quasis.0.value.cooked='sharp']",
        "ExportNamedDeclaration[source.value='sharp'][exportKind!='type']",
        "ExportAllDeclaration[source.value='sharp']",
        "CallExpression[callee.name='require'][arguments.0.value='sharp']"
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "import sharp from 'sharp'",
        "import * as sharp from 'sharp'",
        "import 'sharp'",
        "import sharp, { type Metadata } from 'sharp'",
        "export const load = () => import('sharp')",
        'export const load = () => import(`sharp`)',
        "export { default } from 'sharp'",
        "const sharp = require('sharp')"
      ],
      good: [
        "import { admitImage, encodeVariants } from '~/server/image/pipeline'",
        "import { transcodeTrustedAvifToJpeg } from '~/server/image/transcode'",
        "import type { Metadata } from 'sharp'",
        "import { type Metadata } from 'sharp'"
      ]
    }
  },
  {
    id: 'inv-session-01',
    aliases: ['T37'],
    statement:
      'userStore 与 messageStore 的原始 store (kunUserStore / kunUnreadStore) 只许 store/session.ts 导入: 组件读身份与未读用 useUserStore / useMessageStore, 写只调 store/session.ts 的命令 (登入 signInKunSession、登出 useKunSignOut / endKunClientSession、改动 patchKunUser、未读 applyUnreadSnapshot)',
    reason:
      '两个 store 镜像的是服务端状态, 曾经谁都能整值写入: 登出清理有 4 份 (改密那份漏清未读与分级设置, 两处跳裸 /login), 9 处在 await 之后用点击那一帧的快照整对象回写 (请求交错时互相回滚), 首屏未读快照排在懒块之后无条件写入、盖掉已读接口刚写的新值, 私聊列表用本页数据推导全局未读。这些不变量现在只在 store/session.ts 写一次并有 node 下的行为测试, 拿到原始 store 就能绕开它们。本条只认静态导入',
    removeWhen:
      '客户端会话镜像换成别的机制 (例如改由服务端组件下发、不再有客户端 store)',
    ignores: ['store/session.ts', '**/__tests__/**'],
    enforce: {
      kind: 'import',
      sources: [
        /(^|\/)store\/(userStore|messageStore)(\.[cm]?[jt]sx?)?$/,
        /^\.{1,2}\/(.*\/)?(userStore|messageStore)(\.[cm]?[jt]sx?)?$/
      ],
      importNames: ['kunUserStore', 'kunUnreadStore', '*'],
      allowTypeImports: true
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "import { kunUserStore } from '~/store/userStore'",
        "import { kunUnreadStore as unread } from '../../store/messageStore'",
        "import * as userStore from '~/store/userStore'",
        "import { useUserStore, kunUserStore } from './userStore'",
        "export { kunUnreadStore } from '~/store/messageStore'"
      ],
      good: [
        "import { useUserStore, KUN_GUEST_USER } from '~/store/userStore'",
        "import { useMessageStore } from '~/store/messageStore'",
        "import { patchKunUser, signInKunSession } from '~/store/session'",
        "import type { KunSessionStatus } from '~/store/userStore'",
        "import type { kunUserStore } from '~/store/userStore'"
      ]
    }
  },
  {
    id: 'inv-session-02',
    aliases: ['T37'],
    statement:
      'patchKunUser 的参数只写行内对象字面量, 只放这次改了的字段, 不得带展开 (萌萌点只写增量 moemoepointDelta); 只按原名直接调用: 不改名导入、不对 store/session 做命名空间导入、不把它当值传递',
    reason:
      '合并发生在 store 的 set 里、基于当前状态, 两个在途的保存请求先后落地才不会互相回滚。把组件里拿到的 user (点击那一帧的快照) 展开进参数, 等于又把整份旧值写回去 (P31-01 的写法)。参数类型里 uid / role / moemoepoint 是 never, 整份 UserState 的展开编译不过; 但 TS 不对展开进来的其余属性做多余属性检查, 去掉这三个键再展开、或者先拼好对象再传进来, 类型系统都拦不住。本条按调用点上的名字认, 所以改名导入、命名空间导入 (session.patchKunUser) 与当值传递 (.call、赋给别的变量) 一并禁止, 否则换个名字就绕开了',
    removeWhen: 'patchKunUser 被删除, 或改成按字段的具名命令',
    ignores: ['store/session.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        "CallExpression[callee.name='patchKunUser'] > ObjectExpression > SpreadElement",
        "CallExpression[callee.name='patchKunUser'] > :not(ObjectExpression).arguments",
        // esquery 的正则不收转义的斜杠, 用 . 代替路径分隔符
        "ImportDeclaration[source.value=/store.session(\\.[cm]?[jt]sx?)?$/] > :matches(ImportNamespaceSpecifier, ImportSpecifier[imported.name='patchKunUser'][local.name!='patchKunUser'])",
        "Identifier[name='patchKunUser']:not(CallExpression > Identifier.callee, ImportSpecifier > Identifier)"
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "export const run = (user: any) => patchKunUser({ ...user, bio: 'x' })",
        "export const run = (rest: any) => patchKunUser({ bio: 'x', ...rest })",
        'export const run = (rest: any) => patchKunUser(rest)',
        'export const run = (draft: any) => patchKunUser({ ...draft } as any)',
        "export const run = (on: boolean) => patchKunUser(on ? { bio: 'a' } : { bio: 'b' })",
        "import { patchKunUser as patch } from '~/store/session'",
        "import * as session from '~/store/session'",
        "import * as session from '../../store/session.ts'",
        'export const run = () => { const patch = patchKunUser; return patch }',
        "export const run = () => patchKunUser.call(null, { bio: 'x' })"
      ],
      good: [
        "export const run = () => patchKunUser({ bio: 'x' })",
        'export const run = (name: string) => patchKunUser({ name, moemoepointDelta: -30 })',
        'export const run = (res: { blockedTagIds: number[] }) => patchKunUser({ blockedTagIds: res.blockedTagIds })',
        "export const run = (user: any) => setDraft({ ...user, bio: 'x' })",
        "import { patchKunUser, signInKunSession } from '~/store/session'",
        "export const run = () => patchKunUser?.({ bio: 'x' })",
        "import * as auth from '~/server/auth/session'"
      ]
    }
  },
  {
    id: 'inv-toast-01',
    aliases: ['T49'],
    statement:
      'react-hot-toast 的渲染器 (Toaster、ToastBar、useToaster) 只许 components/kun/toast/KunToaster.tsx 导入, 全站只有 app/layout.tsx 里那一个 KunToaster; 发 toast 照旧用默认导出的 toast',
    reason:
      '弹窗 (components/ui/Modal 的 useModalOverlay, 原来是 HeroUI 的 Modal) 打开时把弹窗以外的 DOM 藏起来 (aria-hidden / inert), 只放过 data-react-aria-top-layer 与 live-announcer: 原来那个直接写在布局里的 <Toaster /> 因此在任何弹窗打开期间都不播报 (48 个弹窗文件里的校验与服务端错误对读屏全部失声)。KunToaster 包了 top-layer 标记、把视觉层静音、统一经 live-announcer 播报; 另起一个渲染器就绕开了这三点 (而且同一条 toast 会显示两次)',
    removeWhen:
      '换掉 react-hot-toast (例如改用 React Aria 的 Toast), KunToaster 随之删除',
    ignores: ['components/kun/toast/KunToaster.tsx', '**/__tests__/**'],
    enforce: {
      kind: 'import',
      sources: ['react-hot-toast', 'react-hot-toast/headless'],
      importNames: ['Toaster', 'ToastBar', 'useToaster']
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "import { Toaster } from 'react-hot-toast'",
        "import toast, { ToastBar } from 'react-hot-toast'",
        "import { useToaster } from 'react-hot-toast/headless'",
        "export { Toaster } from 'react-hot-toast'"
      ],
      good: [
        "import toast from 'react-hot-toast'",
        "import { toast } from 'react-hot-toast'",
        "import type { Toast } from 'react-hot-toast'",
        "import { KunToaster } from '~/components/kun/toast/KunToaster'"
      ]
    }
  },
  {
    id: 'inv-toast-02',
    aliases: ['T49'],
    statement:
      'toast.custom 只经 components/kun/toast/announcement.ts 的 kunToastCustom(render, { announce, ...options }) 调用',
    reason:
      'custom 类型的内容是渲染函数, react-hot-toast 不给它套 role / aria-live, KunToaster 也读不出要播报的文字 (签到结果因此对读屏无声, F05-04)。kunToastCustom 先按 id 登记播报文案再发出; 直接调 toast.custom 就没有文案可播',
    removeWhen: '同 inv-toast-01',
    ignores: ['components/kun/toast/announcement.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        "MemberExpression[object.name='toast']:matches([property.name='custom'][computed=false], [property.value='custom'])",
        "VariableDeclarator[init.name='toast'] > ObjectPattern > Property[key.name='custom']"
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        'export const run = (render: any) => toast.custom(render)',
        "export const run = (render: any) => toast['custom'](render)",
        'export const run = (render: any) => { const { custom } = toast; return custom(render) }'
      ],
      good: [
        "export const run = () => toast.error('评论内容不可为空')",
        "export const run = (render: any) => kunToastCustom(render, { announce: '签到成功' })",
        'export const run = (theme: { custom: string }) => theme.custom'
      ]
    }
  },
  {
    id: 'inv-richtext-01',
    aliases: ['T59'],
    statement:
      '把 HTML 字符串写进页面只许在 components/kun/rich-text/KunRichText.tsx: 简介、评论、备注这类已净化的富文本一律渲染成 <KunRichText html={…} />, 别处不写 dangerouslySetInnerHTML 与 iframe 的 srcDoc (JSX 属性、对象键或赋值), 不给 innerHTML / outerHTML 赋值, 不调 insertAdjacentHTML / setHTMLUnsafe / createContextualFragment / document.write',
    reason:
      '用户内容里的链接要按访客的设置走跳转页、认排除域名, 这件事原先靠每个注入 HTML 的组件自己记得接一个可选的 hook: 四个宿主里后加的两个上线时都漏接 (资源备注三周后才补, 鲲补丁备注一直没接); 评论另用一套「把链接换成 React 组件」的做法, 只有图片的链接不受约束、图文混排丢图、行内链接被顶成单独一行, 为它的非幂等修过两轮。KunRichText 自己渲染这个元素、把监听绑在它的生命周期上, 没有「不接」的写法; 在别处注入 HTML 就绕开了它。本条按常见写法认, 不求穷尽 (Reflect.set、模板字符串计算键这类认不出)',
    removeWhen: '页面不再以 HTML 字符串的形式渲染富文本',
    // 编辑器预览是另一套渲染器, 内容是作者自己正在写的, 链接写死新标签打开;
    // KunCode 高亮的是仓库里的 MDX 代码块;
    // 群发邮件的预览把管理员自己正在写的模板放进独立的 iframe 文档, 不是页面上的用户内容
    ignores: [
      'components/kun/rich-text/KunRichText.tsx',
      'components/kun/editor/MarkdownEditor.tsx',
      'lib/mdx/element/KunCode.tsx',
      'components/admin/email/EmailPreview.tsx'
    ],
    enforce: {
      kind: 'syntax',
      selectors: [
        'JSXAttribute[name.name=/^(dangerouslySetInnerHTML|srcDoc)$/]',
        // 对象字面量里的同名键: 展开进 JSX、createElement 的 props、Object.assign 的来源。
        // 解构出来丢掉 (const { dangerouslySetInnerHTML, ...rest } = props) 不是写入, 不报
        `Property${keyIs('/^(dangerouslySetInnerHTML|srcDoc|srcdoc|innerHTML|outerHTML)$/')}:not(ObjectPattern > Property)`,
        'AssignmentExpression > MemberExpression.left:matches([property.name=/^((inner|outer)HTML|srcdoc)$/], [property.value=/^((inner|outer)HTML|srcdoc)$/])',
        'CallExpression[callee.property.name=/^(insertAdjacentHTML|setHTMLUnsafe|createContextualFragment)$/]',
        "CallExpression[callee.object.name='document'][callee.property.name=/^(write|writeln)$/]"
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        'export const A = ({ html }: { html: KunSafeHtml }) => <div dangerouslySetInnerHTML={kunInnerHtml(html)} />',
        'export const A = ({ html }: { html: KunSafeHtml }) => <div {...{ dangerouslySetInnerHTML: kunInnerHtml(html) }} />',
        'export const A = ({ html }: { html: string }) => <iframe srcDoc={html} />',
        'export const fill = (el: HTMLElement, html: string) => { el.innerHTML = html }',
        "export const fill = (el: HTMLElement, html: string) => { el['outerHTML'] = html }",
        'export const fill = (el: HTMLElement, html: string) => Object.assign(el, { innerHTML: html })',
        'export const fill = (el: HTMLIFrameElement, html: string) => { el.srcdoc = html }',
        "export const fill = (el: HTMLElement, html: string) => el.insertAdjacentHTML('beforeend', html)",
        'export const fill = (el: HTMLElement, html: string) => el.setHTMLUnsafe(html)',
        'export const parse = (html: string) => document.createRange().createContextualFragment(html)',
        'export const fill = (html: string) => document.write(html)'
      ],
      good: [
        'export const A = ({ html }: { html: KunSafeHtml }) => <KunRichText html={html} className="max-w-none" />',
        'export const A = ({ dangerouslySetInnerHTML, ...rest }: any) => <div {...rest} />',
        'export const size = (el: HTMLElement) => el.innerHTML.length',
        "export const clear = (el: HTMLElement) => { el.textContent = '' }",
        "export const log = (stream: { write: (s: string) => void }) => stream.write('x')"
      ]
    }
  },
  {
    id: 'inv-richtext-02',
    aliases: ['T59'],
    statement:
      'react-dom/client (以及同样导出 createRoot 的 react-dom/profiling) 只许 components/patch/introduction/IntroductionTab.tsx 导入 (静态、动态 import 与 require 都算, 纯类型的导入导出除外): 组件不在 React 树之外另起 root',
    reason:
      '在 effect 里 createRoot 就是在改 React 不知道的 DOM: 评论曾这样把链接换成组件, effect 不幂等 (StrictMode 双调用、切换剧透标记之后链接消失), 卸载得推迟到下一轮, root 泄漏修过一次; 编辑器在 toDOM 里这样渲染播放器, root 永不卸载, 每复制一次选区多漏一个。只剩简介里「点了才挂载」的视频还这样做, 它持有并卸载自己的 root',
    removeWhen:
      '不撤; 简介的视频改成不另起 root 的做法 (如 createPortal) 之后只删这条豁免',
    ignores: ['components/patch/introduction/IntroductionTab.tsx'],
    enforce: {
      kind: 'syntax',
      selectors: [
        // 全部成员都带 type 的行内写法与整句 import type / export type 一样会被整句擦除, 不报
        `ImportDeclaration[source.value=${REACT_ROOT_SOURCE}][importKind!='type'][specifiers.length=0]`,
        `ImportDeclaration[source.value=${REACT_ROOT_SOURCE}][importKind!='type'] > :matches(ImportDefaultSpecifier, ImportNamespaceSpecifier, ImportSpecifier[importKind!='type'])`,
        `ImportExpression[source.value=${REACT_ROOT_SOURCE}]`,
        `ImportExpression[source.type='TemplateLiteral'][source.expressions.length=0][source.quasis.0.value.cooked=${REACT_ROOT_SOURCE}]`,
        `ExportNamedDeclaration[source.value=${REACT_ROOT_SOURCE}][exportKind!='type'] > ExportSpecifier[exportKind!='type']`,
        `ExportAllDeclaration[source.value=${REACT_ROOT_SOURCE}][exportKind!='type']`,
        `CallExpression[callee.name='require'][arguments.0.value=${REACT_ROOT_SOURCE}]`
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "import { createRoot } from 'react-dom/client'",
        "import { createRoot, type Root } from 'react-dom/client'",
        "import ReactDOMClient from 'react-dom/client'",
        "import * as ReactDOMClient from 'react-dom/client'",
        "import 'react-dom/client'",
        "import { createRoot } from 'react-dom/profiling'",
        "import { createRoot } from 'next/dist/compiled/react-dom/client'",
        "export const load = () => import('react-dom/client')",
        'export const load = () => import(`react-dom/client`)',
        "export { hydrateRoot } from 'react-dom/client'",
        "export * from 'react-dom/client'",
        "const { createRoot } = require('react-dom/client')"
      ],
      good: [
        "import { createPortal } from 'react-dom'",
        "import type { Root } from 'react-dom/client'",
        "import { type Root } from 'react-dom/client'",
        "export type { Root } from 'react-dom/client'",
        "export { type Root } from 'react-dom/client'",
        "export type * from 'react-dom/client'"
      ]
    }
  },
  {
    id: 'inv-config-01',
    aliases: ['T61'],
    statement:
      '环境变量只在两个读取口读: 构建期内联的公开值 (NEXT_PUBLIC_*、NODE_ENV) 经 config/env.public.ts, 服务端运行期的配置经 config/env.server.ts 的 kunServerEnv (分组、类型转换与回落写在 validations/env-schema.ts)。别处不读 process.env',
    reason:
      "读取点各自承担本该属于 schema 的语义时, schema 与读取点成了两份互相独立的描述: 「本实例的部署源」被抄成 9 份 NODE_ENV 三元式、三种缺省语义 (带回落、不带回落、DEV 与 PROD 合并), 其间修过两轮的仍是逐点修, 新写的路由退回去拿 req.url 当基址; REDIS_PORT 在读取点 parseInt 加非空断言, OIDC issuer 在读取点自带 127.0.0.1 回落; 未声明的键读得到、声明了的键没人读。按 process.env 这个成员访问认 (含 process['env']、从 process 解构出 env、globalThis.process.env), 并禁止导入 process 模块 (import { env } from 'node:process' 之后的 env.X 认不出来, 全局的 process 够用); 把 process 整个当参数传走再读的写法看不到。存量在 eslint-suppressions.json: 读取点原样用值、降级语义由读取者承载的功能组 (S3、Meilisearch、审核、NextMoe 等), 读平台事实的几处 (NEXT_RUNTIME、发布 id), 以及有意没迁的三处 (markdown 缓存的 Redis 开关、两个按键名读的密钥), 只减不增",
    removeWhen:
      '运行时不再经 process.env 取配置 (例如改由注入的配置对象提供), 或环境变量的读取改由类型系统约束',
    ignores: [
      'config/env.public.ts',
      'config/env.server.ts',
      // 构建期的闸门与 Next / Prisma 自己的配置文件: 它们就是「读环境」这件事的入口
      'validations/dotenv-check.ts',
      'next.config.ts',
      'prisma.config.ts',
      // NEXT_RUNTIME 要按字面拼写留在原地, Next 靠它在编译期裁掉另一个 runtime 的分支;
      // 同一个文件里决定起不起 cron 的 KUN_ENABLE_CRON 也在启动这一步读
      'instrumentation.ts',
      // PM2 的进程定义 (scripts/release/layout.cjs 已在 scripts/** 里)
      'ecosystem.config.cjs',
      'scripts/**',
      'migration/**',
      '**/__tests__/**'
    ],
    enforce: {
      kind: 'syntax',
      selectors: [
        "MemberExpression[object.name='process']:matches([computed=false][property.name='env'], [computed=true][property.value='env'], [computed=true][property.quasis.0.value.cooked='env'])",
        "MemberExpression[computed=false][property.name='env'][object.type='MemberExpression'][object.computed=false][object.property.name='process']",
        `:matches(VariableDeclarator[init.name='process'], AssignmentExpression[right.name='process']) > ObjectPattern > Property${keyOrTemplateIs("'env'")}`,
        "ImportDeclaration[source.value=/^(node:)?process$/][importKind!='type']",
        'ImportExpression[source.value=/^(node:)?process$/]',
        "CallExpression[callee.name='require'][arguments.0.value=/^(node:)?process$/]"
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const secret = () => process.env.JWT_SECRET',
        'export const port = parseInt(process.env.REDIS_PORT!)',
        'export const read = (name: string) => process.env[name]',
        "export const origin = process.env.NODE_ENV === 'development' ? process.env.NEXT_PUBLIC_KUN_PATCH_ADDRESS_DEV : process.env.NEXT_PUBLIC_KUN_PATCH_ADDRESS_PROD",
        'export const load = (env: NodeJS.ProcessEnv = process.env) => env.X',
        "export const secret = process['env'].JWT_SECRET",
        'export const secret = process[`env`].JWT_SECRET',
        'const { env } = process\nexport const secret = env.JWT_SECRET',
        'const { env: vars } = process\nexport const secret = vars.JWT_SECRET',
        'export const secret = globalThis.process.env.JWT_SECRET',
        'let env: NodeJS.ProcessEnv\n;({ env } = process)\nexport const secret = env.JWT_SECRET',
        "import { env } from 'node:process'\nexport const secret = env.JWT_SECRET",
        "import proc from 'process'\nexport const secret = proc.env.JWT_SECRET",
        "import * as proc from 'node:process'\nexport const secret = proc.env.JWT_SECRET",
        "export const load = async () => (await import('node:process')).env.JWT_SECRET",
        "const { env } = require('node:process')\nexport const secret = env.JWT_SECRET"
      ],
      good: [
        "import { kunServerEnv } from '~/config/env.server'\nexport const secret = () => kunServerEnv.auth().jwtSecret",
        "import { kunSiteOrigin } from '~/config/env.public'\nexport const link = () => `${kunSiteOrigin()}/login`",
        'export const load = (env: NodeJS.ProcessEnv) => env.X',
        'export const pid = process.pid',
        'export const cwd = () => process.cwd()',
        "export const meta = { env: 'production' }",
        'export const read = (config: { env: string }) => config.env',
        "import type { Process } from 'node:process'\nexport type P = Process"
      ]
    }
  },
  {
    id: 'inv-form-01',
    aliases: ['T63'],
    statement:
      '页面上不直接写 <form> (名为 Form 的组件同理, 例如 react-aria-components 的 <Form>): 表单用 components/kun/form/KunForm.tsx 的 <KunForm onSubmit>, 提交按钮用 <KunSubmitButton>。action 写成字符串的原生提交 (OIDC 同意页的 POST) 除外, 函数形式的 action 不在其列; 只是拿来包一组字段、不提交的容器用 <div>',
    reason:
      '提交入口没有属主: 按钮组件默认 type="button" (当时的 HeroUI Button 与现在的 KunButton 都是), 没有 onSubmit 的 <form> 在只有一个文本字段时, 回车走浏览器的隐式提交, 整页导航到 ?字段=值 (找回密码表单这样潜伏了 23 个月, D10-01), 多于一个字段时回车毫无反应; 同一个按钮既是 submit 又挂 onPress 时, 点击与回车都先跑 onPress 再提交, 一次提交有了两个入口 (登录按钮曾这样写)。手写 onSubmit 的每一份还得各自重学两条: 单飞的置位早于第一个 await (#76), 复位放在 finally (#84)。写一行 onSubmit={(e) => e.preventDefault()} 就能骗过「必须有 onSubmit」的检查, 所以按元素名禁 (<motion.form> 这类成员写法也算)。函数形式的 action 是另一套提交机制, 同样绕过单飞与 noValidate',
    removeWhen:
      'KunForm 被删除, 或表单提交换成别的机制 (例如全面改用 React 的 form action)',
    files: ['components/**', 'app/**'],
    ignores: ['components/kun/form/KunForm.tsx', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        "JSXOpeningElement:matches([name.name=/^(form|Form)$/], [name.property.name='form']):not(:has(> JSXAttribute[name.name='action']:matches([value.type='Literal'], [value.expression.type=/^(Literal|TemplateLiteral)$/])))"
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        'export const A = () => <form className="w-72"><input /></form>',
        'export const A = (p: { run: () => void }) => <form onSubmit={(e) => { e.preventDefault(); p.run() }}><input /></form>',
        'export const A = (p: { run: () => void }) => <form noValidate onSubmit={p.run}><button type="submit">保存</button></form>',
        'export const A = (p: { run: () => void }) => <Form onSubmit={p.run}><input /></Form>',
        'export const A = (p: { save: (data: FormData) => void }) => <form action={p.save}><input /></form>',
        'export const A = (p: { run: () => void }) => <motion.form onSubmit={p.run}><input /></motion.form>'
      ],
      good: [
        'export const A = (p: { run: () => void }) => <KunForm onSubmit={p.run}><KunSubmitButton>保存</KunSubmitButton></KunForm>',
        'export const A = (p: { path: string }) => <form method="post" action={`${p.path}/confirm`}><button type="submit">同意授权</button></form>',
        'export const A = () => <form method="post" action="/oidc/interaction/confirm"><button type="submit">同意授权</button></form>',
        'export const A = () => <div className="w-72"><input /></div>',
        'export const A = (p: { form: string }) => <button form={p.form}>x</button>'
      ]
    }
  },
  {
    id: 'inv-form-02',
    aliases: ['T63'],
    statement:
      "按键是不是回车只经 utils/kunKeyboard.ts 判定: 文本输入框上「确认」用 isKunCommitEnter, 要分开处理输入法的用 isKunEnterKey + isKunImeEnter, 当按钮用的非按钮元素用 isKunActivationKey。别处不拿 'Enter' 字面量做比较",
    reason:
      "输入法选字时按回车确认候选, 同样触发 key 为 'Enter' 的 keydown: 多数浏览器靠 isComposing 认, Safari 先送达 compositionend、只剩 keyCode 229 可辨。手写的回车处理器漏了守卫, 就把没输完的内容发出去 / 加成别名 / 拿去搜索。守卫曾在 10 个文件里各抄一份 (9d5600fa), 靠一份按文件名列的清单测试守着: 新写的处理器不在清单里, 守卫写在动作之后也能通过。按字面量认 (=== / !==、switch 的 case、数组字面量的 includes / indexOf, 以及拿 keyCode / which 与 13 比); 把 'Enter' 先存进常量再比、拿它当对象的键查表、放进 Set 的写法看不到",
    removeWhen:
      '按键处理全部改由不暴露 key 的组件层承担 (例如 react-aria 的 onAction / 原生表单提交), 仓库里不再有自己解释回车的代码',
    files: [
      'components/**',
      'app/**',
      'hooks/**',
      'utils/**',
      'store/**',
      'lib/**'
    ],
    ignores: ['utils/kunKeyboard.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `BinaryExpression[operator=/^[!=]==?$/] > ${ENTER_LITERAL}`,
        `SwitchCase > ${ENTER_LITERAL}.test`,
        `CallExpression > MemberExpression.callee[property.name=/^(includes|indexOf)$/] > ArrayExpression.object > ${ENTER_LITERAL}`,
        'BinaryExpression[operator=/^[!=]==?$/]:has(> MemberExpression[property.name=/^(keyCode|which)$/]) > Literal[value=13]'
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "export const onKeyDown = (e: KeyboardEvent, run: () => void) => { if (e.key === 'Enter') run() }",
        "export const onKeyDown = (e: KeyboardEvent, run: () => void) => { if (e.key !== 'Enter' && e.key !== ' ') return; run() }",
        "export const onKeyDown = (e: KeyboardEvent, run: () => void) => { if ('Enter' == e.key) run() }",
        "export const onKeyDown = (e: KeyboardEvent, run: () => void) => { switch (e.key) { case 'Enter': run() } }",
        "export const onKeyDown = (e: KeyboardEvent, run: () => void) => { if (['Enter', ' '].includes(e.key)) run() }",
        'export const onKeyDown = (e: KeyboardEvent, run: () => void) => { if (e.key === `Enter`) run() }',
        "export const onKeyDown = (e: KeyboardEvent, run: () => void) => { if (e.code === 'Enter') run() }",
        'export const onKeyDown = (e: KeyboardEvent, run: () => void) => { if (e.keyCode === 13) run() }',
        'export const onKeyDown = (e: KeyboardEvent, run: () => void) => { if (13 == e.which) run() }'
      ],
      good: [
        'export const onKeyDown = (e: any, run: () => void) => { if (isKunCommitEnter(e)) run() }',
        'export const onKeyDown = (e: any, run: () => void) => { if (!isKunActivationKey(e)) return; run() }',
        "export const onKeyDown = (e: KeyboardEvent, close: () => void) => { if (e.key === 'Escape') close() }",
        "export const hint = '按 Enter 发送，Ctrl+Enter 换行'",
        'export const A = () => <input enterKeyHint="search" aria-keyshortcuts="Enter" />',
        "export const keys = ['Enter', 'Escape']",
        'export const isSlot = (e: KeyboardEvent, n: number) => e.key === `Enter${n}`',
        'export const onKeyDown = (e: KeyboardEvent, close: () => void) => { if (e.keyCode === 27) close() }',
        'export const isThirteen = (count: number) => count === 13'
      ]
    }
  },
  {
    id: 'inv-form-03',
    aliases: ['T63'],
    statement:
      'react-hook-form 的 resolver 只由 components/kun/form/useKunZodForm.ts 接上: 别处的 useForm 不写 resolver, 也不导入 @hookform/resolvers。要客户端 zod 校验的表单用 useKunZodForm(表单自己的 schema 投影, { inline }), 不要的直接用 KunForm、只在服务端校验',
    reason:
      'resolver 只在 handleSubmit / trigger 时运行。挂着 resolver 却走 onPress + watch() 提交的表单, 校验从不执行, 而「挂空」和「在跑」从外面看一模一样 (Login、EditTagModal、CompanyFormModal 三处死 resolver 悬了四个月, #83)。反过来拿整份请求体 schema 接上 handleSubmit: 表单不管的字段 (验证码弹窗之后才注入的 captcha) 让填对了的输入也过不去, 错误又没有界面出口, 按钮像是坏了 (08-09 登录表单的 P0)。useKunZodForm 把 resolver 与 handleSubmit 一起给出, 并把没有出口的第一条错误弹出来。资源发布 / 编辑表单自带 resolver (校验 toRequest 之后的请求体、由 setValue / trigger 驱动), 是写明原因的行内豁免。把 resolver 放进变量再整个传给 useForm、经 form.control.handleSubmit 绕开兜底的写法看不到',
    removeWhen:
      'useKunZodForm 被删除, 或表单校验不再经 react-hook-form 的 resolver',
    ignores: ['components/kun/form/useKunZodForm.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `CallExpression:matches([callee.name='useForm'], [callee.property.name='useForm']) > ObjectExpression > Property${keyIs('/^resolver$/')}`,
        // 整句 import type 与全部成员都带 type 的行内写法会被编译器擦掉, 不算
        "ImportDeclaration[source.value=/^@hookform.resolvers/][importKind!='type']:has(> :matches(ImportDefaultSpecifier, ImportNamespaceSpecifier, ImportSpecifier[importKind!='type']))",
        'ImportExpression[source.value=/^@hookform.resolvers/]',
        // 从别的文件转出去, 等于把这个导入重新开给全仓
        ":matches(ExportNamedDeclaration, ExportAllDeclaration)[source.value=/^@hookform.resolvers/][exportKind!='type']"
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        'export const useA = (schema: any) => useForm({ resolver: zodResolver(schema), defaultValues: { name: "" } })',
        'export const useA = (resolver: any) => useForm({ resolver })',
        'export const useA = (resolver: any) => RHF.useForm<{ name: string }>({ resolver, mode: "onChange" })',
        "import { zodResolver } from '@hookform/resolvers/zod'\nexport const r = zodResolver",
        "export const load = () => import('@hookform/resolvers/zod')",
        "import resolvers, { type Resolver } from '@hookform/resolvers/zod'\nexport const r = resolvers",
        "export { zodResolver } from '@hookform/resolvers/zod'",
        "export * from '@hookform/resolvers/zod'"
      ],
      good: [
        "export const useA = (schema: any) => useKunZodForm(schema, { inline: ['name'], defaultValues: { name: '' } })",
        "export const useA = () => useForm({ defaultValues: { name: '' } })",
        "import type { Resolver } from 'react-hook-form'\nexport type R = Resolver",
        "import type { Resolver } from '@hookform/resolvers/zod'\nexport type R = Resolver",
        "import { type Resolver } from '@hookform/resolvers/zod'\nexport type R = Resolver",
        'export const options = { resolver: 1 }'
      ]
    }
  },
  {
    id: 'inv-ui-01',
    aliases: ['HeroUI v3'],
    statement:
      "react-aria 家族 (react-aria、react-aria-components、react-stately 连同子路径, 拆包 @react-aria/*、@react-stately/*、@react-types/*) 只许 components/ui/ 导入, 纯类型导入、转出、import() 与 require 都算: 调用点从 '~/components/ui/<名字>' 的同名模块拿组件、hook 与类型 (要 react-aria 的类型时由那个模块转出)。例外只有挂 I18nProvider 的两个 Provider (app/providers.tsx、tools/ui-gallery/app/GalleryProviders.tsx) 与 toast 的播报 (components/kun/toast/announcement.ts)",
    reason:
      'components/ui 是调用点与控件实现之间的隔离层。原来隔开的是 HeroUI: 换实现时调用点留着原来的属性词汇, 只动这一层, 对照页 (tools/ui-gallery) 换实现前后比的是同一批导入。HeroUI 删掉之后实现是 react-aria 的 hook 与 react-aria-components 加冻结的 v2 类名表, 要隔开的换成了 react-aria: 它的缺省行为跟着版本变 (3.54 的 useTooltipTrigger 不再给非交互的触发器 tabIndex), 输入法选字时的回车与 Esc、关列表那一下 Esc 的归属、焦点归还这类修正也只写在 components/ui 里。调用点直接用 react-aria, 同一个控件就一处照这一层的规矩、一处照 react-aria 的缺省, 升级时又得逐个改调用点。类型也算: 拿 react-aria 的 Key / Selection / PressEvent 写处理函数, 调用点同样绑在它的 API 上。三个例外都不是控件: I18nProvider 给全站的 react-aria hook 定语言环境 (站点与对照页各挂一次), live-announcer 是 toast 播报用的常驻 live region (弹窗藏起外部时放过它)。按说明符认, 类型位置的 import() (typeof import(…)) 看不到',
    removeWhen:
      'components/ui 不再基于 react-aria 实现, 或不再保留 components/ui 这一层 (调用点直接用组件库的 API)',
    ignores: [
      'components/ui/**',
      '**/__tests__/**',
      // 全站 react-aria hook 读的语言环境 (I18nProvider locale="zh-CN"), 对照页挂同一个
      'app/providers.tsx',
      'tools/ui-gallery/app/GalleryProviders.tsx',
      // KunToaster 每条 toast 经 react-aria 的 live-announcer 播报一次 (见 inv-toast-01)
      'components/kun/toast/announcement.ts'
    ],
    enforce: {
      kind: 'syntax',
      selectors: [
        // 整句 import type、行内 type 成员与只为副作用的导入都算
        `ImportDeclaration[source.value=${REACT_ARIA_SOURCE}]`,
        `ExportNamedDeclaration[source.value=${REACT_ARIA_SOURCE}]`,
        `ExportAllDeclaration[source.value=${REACT_ARIA_SOURCE}]`,
        `ImportExpression[source.value=${REACT_ARIA_SOURCE}]`,
        `ImportExpression[source.type='TemplateLiteral'][source.expressions.length=0][source.quasis.0.value.cooked=${REACT_ARIA_SOURCE}]`,
        `CallExpression[callee.name='require'][arguments.0.value=${REACT_ARIA_SOURCE}]`
      ]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "import { useButton } from 'react-aria'",
        "import { Button, Dialog } from 'react-aria-components'",
        "import { useOverlayTriggerState } from 'react-stately'",
        "import { useFocusRing } from '@react-aria/focus'",
        "import { useSelectState } from '@react-stately/select'",
        "import type { AriaButtonProps } from '@react-types/button'",
        "import type { Key } from 'react-stately'",
        "import { type PressEvent } from 'react-aria'",
        "import { announce } from 'react-aria/private/live-announcer/LiveAnnouncer'",
        "import { announce } from '@react-aria/live-announcer'",
        "export { Button } from 'react-aria-components'",
        "export type { Selection } from 'react-stately'",
        "export * from 'react-aria'",
        "export const load = () => import('react-aria-components')",
        'export const load = () => import(`react-aria-components`)',
        "const aria = require('react-aria')"
      ],
      good: [
        "import { KunButton } from '~/components/ui/Button'",
        "import { Tabs, Tab } from '~/components/ui/Tabs'",
        "import { useDisclosure } from '~/components/ui/useDisclosure'",
        "import type { KunSelectOption } from '~/components/ui/Select'",
        "import toast from 'react-hot-toast'",
        "import { parseDate } from '@internationalized/date'"
      ]
    }
  },
  {
    id: 'inv-ui-02',
    aliases: ['T65'],
    statement:
      '下拉只经 components/ui/Select.tsx 的 KunSelect (单选) / KunMultiSelect (多选): 选项写成 KunSelectOption 表, 回调拿到的是表里那一项的 value。造下拉的原语 (react-aria 的 useSelect / HiddenSelect、react-stately 的 useSelectState、react-aria-components 的 Select / SelectValue, 以及拆包 @react-aria/select、@react-stately/select 里的同名导出) 只许 Select.tsx 导入, components/ui 里的别的模块也一样',
    reason:
      '选择组件报给调用方的是键或键的集合: 单选可能报空 (HeroUI 的单选再点一次已选项、在列表里按 Esc 就清空; react-aria 3.54 的列表恒带 disallowEmptySelection, 但隐藏的原生 select 被填成空项时走 react-stately 的 setValue, 不看它), 多选可能带上禁用的项。原来每个调用点各自解码、各自设防, 写法有三种, 还有几处没写: 后台用户编辑的「状态」下拉把空串经 Number() 解成 0 (正常), 保存就把封禁的用户解封了 (P23-01); 评分弹窗把 undefined 存进 state; OIDC 表单的认证方式成了空串。KunSelect 始终受控、拿报上来的键回选项表查 (规则在 selectValue.ts), 查不到表里未禁用的项就不回调, 这一类在构造上不出现。拿这些原语另造一个下拉, 就回到每处各自解码: components/ui 之外由 inv-ui-01 拦着, 这一条连 components/ui 里的别的模块也挡住',
    removeWhen:
      '选择组件自己不再把空选择与禁用项报给调用方, 或报给调用方的不再是要解码的键',
    ignores: ['components/ui/Select.tsx', '**/__tests__/**'],
    enforce: {
      kind: 'import',
      sources: [
        'react-aria',
        'react-stately',
        'react-aria-components',
        /^@react-(aria|stately)\/select$/
      ],
      // '*': import * as A 之后写 A.useSelect 同样拿得到
      importNames: [
        'useSelect',
        'HiddenSelect',
        'useSelectState',
        'Select',
        'SelectValue',
        '*'
      ],
      allowTypeImports: true
    },
    examples: {
      file: 'components/ui/KunInvariantExample.tsx',
      bad: [
        "import { useSelect, HiddenSelect } from 'react-aria'",
        "import { useSelectState } from 'react-stately'",
        "import { Select, SelectValue } from 'react-aria-components'",
        "import { useSelect } from '@react-aria/select'",
        "import { useComboBox, useSelect as useAriaSelect } from 'react-aria'",
        "import * as Aria from 'react-aria'",
        "export { Select } from 'react-aria-components'"
      ],
      good: [
        "import { KunSelect, KunMultiSelect } from '~/components/ui/Select'",
        "import type { KunSelectOption } from '~/components/ui/Select'",
        "import { useComboBox, useListBox } from 'react-aria'",
        "import { useComboBoxState } from 'react-stately'",
        "import type { SelectState } from 'react-stately'",
        "import type { SelectProps } from 'react-aria-components'"
      ]
    }
  },
  {
    id: 'inv-ui-03',
    aliases: ['T65'],
    statement:
      '内容图用 components/ui/Image.tsx 的 KunImage (默认可见, 不收 loading), 确实要 loading="lazy" 的用原生 <img>。冻结的 v2 image 类名表 (components/ui/v2/image.gen) 只许 Image.tsx 导入',
    reason:
      'v2 的 img 槽位基类是 opacity-0, 靠 data-loaded 显现, 而加载状态在水合之前恒为 pending: 照这张表画出来的内容图要等水合完成才看得见 (C1, LCP 被水合时刻卡住), 水合失败就一直看不见。HeroUI 的 Image 就是这样, 还把 loading="lazy" 原样交给游离的探测图: Chrome 不为游离的 lazy 图发请求, 状态永远停在 loading, onError 不触发, 封面的失败回落随之失效。这两条原来靠一份点名 6 个组件的清单测试守着, 清单之外的调用点 (doc/Card) 就带着 lazy; 之后由本条拦 HeroUI 的 Image。KunImage 照这张表画, 但把 opacity-100 垫在调用方的 className 前面, 类型上去掉 loading 与 fallbackSrc。HeroUI 删掉之后, 画得出「水合之前看不见的图」的只剩这张表: 在别的模块里拿它另画一个图片组件, 就绕开了 KunImage 的这两条',
    removeWhen:
      'v2 image 表的 img 槽位不再以 opacity-0 起步 (裁表或换外观时), 或 KunImage 不再基于这张表',
    ignores: ['components/ui/Image.tsx', '**/__tests__/**'],
    enforce: {
      kind: 'import',
      // 别名与相对路径两种写法都认
      sources: [/(^|\/)v2\/image\.gen(\.ts)?$/],
      allowTypeImports: true
    },
    examples: {
      file: 'components/ui/KunInvariantExample.tsx',
      bad: [
        "import { v2Image } from './v2/image.gen'",
        "import { v2Image } from '~/components/ui/v2/image.gen'",
        "import { v2ImageRac } from '../ui/v2/image.gen.ts'",
        "import * as tables from './v2/image.gen'",
        "export { v2Image } from './v2/image.gen'"
      ],
      good: [
        "import { KunImage } from '~/components/ui/Image'",
        "import Image from 'next/image'",
        "import { v2Avatar } from './v2/avatar.gen'",
        "import type { V2ImageSlot } from './v2/image.gen'"
      ]
    }
  },
  {
    id: 'inv-ui-04',
    aliases: ['C34'],
    statement:
      '列表卡片上的徽章 (ResourceAttribute、ResourceCard、company/Card) 不用 components/ui/Chip, 用 components/kun/StaticChip.tsx 的 KunStaticChip',
    reason:
      '/resource 首屏 225 个、/company 300 个徽章, 每个的成本都乘上这个数。components/ui/Chip 没有每个实例的 hook (只有关闭钮带), 但每个 chip 仍比 KunStaticChip 多渲染一层包裹的 span 与更多类名: Node 下的 SSR 微基准 (每次渲染 300 个 sm flat chip) 约 2 倍耗时、HTML 约多 40% (2026-12-11); C34 的浏览器水合口径没有重跑。本条起于 C34: 当时的 HeroUI Chip 每个实例都要跑 usePress / useFocusRing 与 3 次 tailwind-variants 类名计算 (50 张卡的水合任务 144ms → 88ms, SSR 8.0ms → 2.2ms)。纯展示的徽章不需要多出来的这些; 带关闭、头像或可点击的 Chip 不在这三个文件里, 照旧用 components/ui/Chip',
    removeWhen:
      '这三处的徽章需要 components/ui/Chip 才有的交互 (届时先重新量渲染成本), 或 KunStaticChip 并回 components/ui/Chip',
    files: [
      'components/kun/ResourceAttribute.tsx',
      'components/resource/ResourceCard.tsx',
      'components/company/Card.tsx'
    ],
    enforce: {
      kind: 'import',
      // 别名与相对路径两种写法都认
      sources: [/(^|\/)ui\/Chip(\.tsx?)?$/],
      importNames: ['Chip', '*']
    },
    examples: {
      file: 'components/company/Card.tsx',
      bad: [
        "import { Chip } from '~/components/ui/Chip'",
        "import { Chip } from '../ui/Chip'",
        "import { Chip as Badge } from '~/components/ui/Chip.tsx'",
        "import * as ui from '~/components/ui/Chip'",
        "export { Chip } from '~/components/ui/Chip'"
      ],
      good: [
        "import { KunStaticChip } from '~/components/kun/StaticChip'",
        "import { Card, CardBody } from '~/components/ui/Card'",
        "import { Avatar } from '~/components/ui/Avatar'"
      ]
    }
  },
  {
    id: 'inv-ui-05',
    aliases: ['C47'],
    statement:
      '作品简介里的标签 (components/patch/introduction/Tag.tsx) 不包 components/ui/Tooltip, 提示用原生 title',
    reason:
      '登录态的 /[id] 简介一次渲染 20–165 个标签, 每个标签上的提示成本都乘上这个数。本条起于 C47: 当时每个水合出来的 HeroUI Tooltip 都经 useOverlayPosition → useLocale → useIsSSR, 在水合之后强制一次同步重渲染, cloneElement 出来的 trigger 跟着重渲染一遍 (关着的 Tooltip 贵在这里, 不在监听与 ResizeObserver), 移动端 4 倍降速下 TBT 多 8.5 / 24 / 70ms (40 / 87 / 165 个标签)。components/ui/Tooltip 只在打开之后才挂定位层, 关着时不跑 useOverlayPosition, 那一次同步重渲染不再适用; 但每个实例仍跑 useTooltipTriggerState / useTooltipTrigger 并克隆 trigger, 这份成本没有重新量过, 所以照旧用原生 title',
    removeWhen:
      '标签改成按需挂载提示 (首次悬停才渲染), 或在登录态 /[id] 上重新量过: 165 个标签都包 components/ui/Tooltip 时 TBT 的增量可以忽略',
    files: ['components/patch/introduction/Tag.tsx'],
    enforce: {
      kind: 'import',
      // 别名与相对路径两种写法都认
      sources: [/(^|\/)ui\/Tooltip(\.tsx?)?$/],
      importNames: ['Tooltip', '*']
    },
    examples: {
      file: 'components/patch/introduction/Tag.tsx',
      bad: [
        "import { Tooltip } from '~/components/ui/Tooltip'",
        "import { Tooltip } from '../../ui/Tooltip'",
        "import * as ui from '~/components/ui/Tooltip'",
        "export { Tooltip } from '~/components/ui/Tooltip'"
      ],
      good: [
        "import { Chip } from '~/components/ui/Chip'",
        "import { Link } from '~/components/ui/Link'",
        "import type { TooltipProps } from '~/components/ui/Tooltip'"
      ]
    }
  },
  {
    id: 'inv-page-01',
    aliases: ['T71'],
    statement:
      'offset 分页不直接写 skip: 用 server/db/offsetPage.ts 的 kunPageSlice(input, orderBy) (手里是偏移量时用 kunOffsetSlice), 在 findMany 的参数里展开, 展开之后不再另写 orderBy; 它的 orderBy 是末位为本模型 { id } 的元组, 方向跟着支撑索引或既有裁定走',
    reason:
      'Prisma 只在没写 orderBy 而带了 take / skip 时才补 ORDER BY id ASC, 写了非唯一的排序键就原样发出 ORDER BY <键> LIMIT OFFSET。PostgreSQL 对并列行在不同的 LIMIT / OFFSET 下不保证先后一致: 并列组跨页边界时, 有的行在两页各出现一次, 有的行哪一页都不出现 (会社列表 4791 行里有 886 行翻遍所有页也看不到)。「orderBy 以唯一键收尾」原来由 33 个调用点各自持有: 7 个月里 6 次点修只补了 12 处, 同一个提交里就漏掉 3 个兄弟列表, 两处测试把缺陷形状写成了期望值, 到收口时仍有 18 处只按 created 或 count 排。只检查 orderBy 的字面形状看不见变量形式的 orderBy (用户可排序的列表正是这种写法), 所以反过来禁 skip: 不经原语写不出分页, 原语的参数类型又只收主键收尾的 orderBy。展开之后再写的 orderBy 会盖掉原语给的那一个 (写在展开之前的 tsc 自己会报), 一并报。skip 按键名认 (标识符、简写、字符串键、模板字符串计算键), include / select 里嵌套的也报。看不到的: 写成赋值 (args.skip = n)、raw SQL 的 OFFSET、把原语的返回值先存进变量再展开之后改写 orderBy。管的是能放查询与查询片段的目录, 客户端目录与 scripts/ 的批处理不管; 键名撞上的非查询对象 (zod 字段、日志字段) 在该行写 eslint-disable 并带原因',
    removeWhen:
      'Prisma 在 orderBy 不唯一时自己补主键决胜, 或列表分页全部换成 keyset / 游标',
    files: [
      'app/**',
      'server/**',
      'lib/**',
      'utils/**',
      'constants/**',
      'middleware/**',
      'prisma/**'
    ],
    ignores: ['server/db/offsetPage.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `ObjectExpression > Property${keyOrTemplateIs("'skip'")}`,
        `ObjectExpression > SpreadElement:has(${PAGE_SLICE_CALL}) ~ Property${keyOrTemplateIs("'orderBy'")}`
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "export const q = (db: any, offset: number) => db.patch_rating.findMany({ orderBy: { created: 'desc' }, skip: offset, take: 10 })",
        "export const q = (db: any, page: number, limit: number) => db.patch.findMany({ orderBy: [{ created: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit })",
        'export const q = (db: any, skip: number, take: number) => db.user.findMany({ skip, take })',
        "export const q = (db: any) => db.patch_tag.findMany({ 'skip': 100, take: 100 })",
        "export const q = (db: any) => db.patch_tag.findMany({ ['skip']: 100, take: 100 })",
        'export const q = (db: any) => db.patch_tag.findMany({ [`skip`]: 100, take: 100 })',
        'export const paging = (page: number, limit: number) => ({ skip: (page - 1) * limit, take: limit })',
        'export const q = (db: any) => db.patch.findMany({ include: { comment: { skip: 10, take: 10 } } })',
        'export const q = (db: any, paginated: boolean) => db.user_patch_favorite_folder.findMany({ skip: paginated ? 10 : undefined })',
        "import { kunPageSlice } from '~/server/db/offsetPage'\nexport const q = (db: any, input: { page: number; limit: number }) => db.patch.findMany({ ...kunPageSlice(input, [{ id: 'desc' }]), orderBy: { created: 'desc' } })",
        "import { kunOffsetSlice } from '~/server/db/offsetPage'\nexport const q = (db: any, orderBy: object) => db.patch.findMany({ ...kunOffsetSlice(0, 10, [{ id: 'asc' }]), select: { id: true }, orderBy })",
        "import { kunPageSlice } from '~/server/db/offsetPage'\nexport const q = (db: any, input: { page: number; limit: number }, paged: boolean) => db.patch.findMany({ ...(paged ? kunPageSlice(input, [{ id: 'desc' }]) : {}), orderBy: { created: 'desc' } })",
        "import * as page from '~/server/db/offsetPage'\nexport const q = (db: any, input: { page: number; limit: number }) => db.patch.findMany({ ...page.kunPageSlice(input, [{ id: 'desc' }]), 'orderBy': { created: 'desc' } })"
      ],
      good: [
        "import { kunPageSlice } from '~/server/db/offsetPage'\nexport const q = (db: any, input: { page: number; limit: number }) => db.patch_rating.findMany({ where: { patch_id: 1 }, ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]) })",
        "import { kunOffsetSlice } from '~/server/db/offsetPage'\nexport const q = (db: any, offset: number) => db.patch.findMany({ ...kunOffsetSlice(offset, 1, [{ id: 'asc' }]), select: { id: true } })",
        "export const q = (db: any) => db.patch.findMany({ orderBy: { created: 'desc' }, take: 10 })",
        "import { kunPageSlice } from '~/server/db/offsetPage'\nexport const n = (input: { page: number; limit: number }) => { const { skip } = kunPageSlice(input, [{ id: 'desc' }]); return skip }",
        'export const w = (db: any) => db.patch_alias.createMany({ data: [], skipDuplicates: true })',
        'export interface Paging { skip: number; take: number }',
        'export const f = (args: { skip: number }) => args.skip + 1',
        "import { kunPageSlice } from '~/server/db/offsetPage'\nexport const q = (db: any, input: { page: number; limit: number }) => db.patch_resource.findMany({ ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]), select: { id: true, links: { orderBy: { sort_order: 'asc' }, take: 1 } } })",
        "import { kunPageSlice } from '~/server/db/offsetPage'\nexport const q = (db: any, input: { page: number; limit: number }) => db.patch.findMany({ ...kunPageSlice(input, [{ id: 'desc' }]), take: input.limit + 1 })",
        "export const q = (db: any, rest: object) => db.patch.findMany({ ...rest, orderBy: { created: 'desc' }, take: 10 })"
      ]
    }
  },
  {
    id: 'inv-link-01',
    aliases: ['T55'],
    statement:
      'Galgame 深链 (/[id] 的 ?tab= 与 commentId / ratingId / resourceId / resourceSection / folderId 参数) 只由 utils/patch/patchLink.ts 的构造器拼出, 别处的字符串与模板里不写这些参数',
    reason:
      '写进 user_message.link 的链接落库之后不随代码升级, 又同时是 createDedupMessage 的去重键和取消点赞 / 删除内容时 deleteMany 的清理键: 构造与清理不同源、参数名或顺序差一个字节, 存量站内信就静默落空、清理键静默失配。手拼曾散在 10 个文件里, 举报后台的手拼漏掉了资源维度 (资源评论落到游戏的讨论版), 资源链接把可以编辑的分区抄进了落库的链接 (改分区之后取消点赞删不掉旧通知)。构造器的形参只收不可变的标识, 金样表断言每种形态的完整字符串。看不到的: 用 URLSearchParams / 对象字面量拼出来的参数、插值出来的页签名 (?tab=${t})、把参数名拆开拼接。它也不看路径: 别的地址带同名参数一样报, 那时改用查询对象。资源详情页的路径 (/{u}/resource/{r}) 与对象存储 key 的模板片段相同, 不拦, 靠 buildResourceDetailPath 收口',
    removeWhen: '游戏页不再用查询参数表达深链目标',
    ignores: ['utils/patch/patchLink.ts', '**/__tests__/**', 'lint/**'],
    enforce: {
      kind: 'syntax',
      selectors: [],
      strings: [
        /[?&](?:tab=(?:introduction|resources|comments|rating)|(?:commentId|ratingId|resourceId|resourceSection|folderId)=)/
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const link = (u: string, id: number) => `/${u}?tab=rating&ratingId=${id}`',
        'export const link = (u: string, id: number, section: string) => `/${u}?tab=resources&resourceSection=${section}&resourceId=${id}`',
        'export const link = (u: string, folderId: number) => `/${u}?folderId=${folderId}`',
        'export const prefix = (u: string, r: number) => `/${u}/resource/${r}?commentId=`',
        "export const link = (u: string, id: number) => '/' + u + '?tab=comments&commentId=' + id",
        'export const tab = (u: string) => `/${u}?tab=introduction`'
      ],
      good: [
        "import { buildRatingLink } from '~/utils/patch/patchLink'\nexport const link = (u: string, id: number) => buildRatingLink(u, id)",
        '// 深链 ?commentId= 由页面解析后经 props 传入\nexport const a = 1',
        'export const key = (patchId: number, segment: string) => `patch/${patchId}/resource/${segment}`',
        'export const api = (uid: number) => `/api/user/profile/comment?uid=${uid}&page=1`',
        "export const settings = '/settings?tab=account'"
      ]
    }
  },
  {
    id: 'inv-motion-01',
    aliases: ['T82'],
    statement:
      "滚动调用 (scrollTo / scrollBy / scrollIntoView) 的 behavior 只取 utils/kunMotion.ts 的 kunScrollBehavior(), 调用点不写 'smooth' 字面量: behavior 的值里任何位置出现都报, 自己按偏好挑 (reduced ? 'auto' : 'smooth') 也报",
    reason:
      "behavior 写死成 'smooth', 站点就不再看访客的「减少动态效果」, 平滑与否只剩浏览器自己决定。这条保证此前只存在于作者记得的地方: 文档目录 (TableOfContents) 在 2026-06-07 (1984cdb8) 自己读了偏好, 另外 10 处字面量 'smooth' 一处也没照抄: 8 处早于它, 游戏页 tabs 在 3.5 个月后 (9e4decfd) 又加了一处, components/ui 重写 tabs 与分页 (9722f932, scrollWithin.ts) 再带进一处。按 behavior 键下的字面量 (字符串或不带插值的模板字符串) 认; 看不到的: 先把 'smooth' 存进变量或常量再传、第三方库自己发起的平滑滚动、CSS 的 scroll-behavior: smooth 与 Tailwind 里对应的工具类 (有了它们, kunScrollBehavior() 给的 'auto' 也是平滑)",
    removeWhen:
      "站点不再用 JS 发起平滑滚动, 或浏览器让 behavior: 'smooth' 自己遵从「减少动态效果」",
    files: [
      'components/**',
      'app/**',
      'hooks/**',
      'utils/**',
      'store/**',
      'lib/**'
    ],
    ignores: ['**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [`Property${keyIs('/^behavior$/')} ${SMOOTH_LITERAL}`]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "export const top = () => window.scrollTo({ top: 0, behavior: 'smooth' })",
        "export const go = (el: HTMLElement) => el.scrollIntoView({ behavior: 'smooth', block: 'center' })",
        "export const go = (el: HTMLElement, reduced: boolean) => el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })",
        'export const by = (frame: HTMLElement, left: number) => frame.scrollBy({ left, behavior: `smooth` })',
        "export const options: ScrollIntoViewOptions = { behavior: 'smooth' as const }"
      ],
      good: [
        "import { kunScrollBehavior } from '~/utils/kunMotion'\nexport const top = () => window.scrollTo({ top: 0, behavior: kunScrollBehavior() })",
        "export const kunScrollBehavior = (reduced: boolean): ScrollBehavior => (reduced ? 'auto' : 'smooth')",
        "export const jump = () => window.scrollTo({ top: 0, behavior: 'instant' })",
        "export const near = (el: HTMLElement) => el.scrollIntoView({ block: 'nearest' })",
        "export type Options = { behavior: 'smooth' | 'auto' }",
        "export const curve = { easing: 'smooth' }"
      ]
    }
  },
  {
    id: 'inv-motion-02',
    aliases: ['T82'],
    statement:
      'JS 不自己读「减少动态效果」: 媒体查询文本 prefers-reduced-motion 只写在 utils/kunMotion.ts, 别处调它的 kunPrefersReducedMotion() / kunScrollBehavior(), 要订阅的用 hooks/useKunReducedMotion.ts (字符串字面量与模板字符串里出现即报, 不分大小写)',
    reason:
      "3 个文件曾各写一份 matchMedia('(prefers-reduced-motion: reduce)'): 文档目录 (1984cdb8, 2026-06-07)、验证码弹窗的换字动画 (fe491760, 2026-11-21)、下拉菜单的勾选图标 (f2f3582b, 2026-12-11, 照抄 v2 的 menu-selected-icon)。三处各写各的, 读法与服务端上的取值各定各的 (只有下拉菜单那份带 typeof window 守卫), 别处要不要读、怎么读只能照抄其中一份; 读取口只剩一个之后都只在一处定。按查询文本认: Tailwind 的 motion-reduce: / motion-safe: 类名不含这段文本, 不报; 注释不报。看不到的: 把查询文本拆开拼接、framer-motion 的 useReducedMotion (它自己读偏好; framer-motion 的动画走 app/providers.tsx 的 MotionConfig, reducedMotion 设为 user)",
    removeWhen: 'JS 里不再有按这个偏好分支的滚动或动画',
    files: [
      'components/**',
      'app/**',
      'hooks/**',
      'utils/**',
      'store/**',
      'lib/**'
    ],
    ignores: ['utils/kunMotion.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [],
      strings: [/prefers-reduced-motion/i]
    },
    examples: {
      file: 'components/kun/KunInvariantExample.tsx',
      bad: [
        "export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches",
        "export const QUERY = '(prefers-reduced-motion: reduce)'",
        'export const query = (value: string) => `(prefers-reduced-motion: ${value})`',
        "export const reduced = () => matchMedia('(PREFERS-REDUCED-MOTION: REDUCE)').matches",
        "export const css = '@media (prefers-reduced-motion: no-preference) { .a { transition: none } }'"
      ],
      good: [
        "import { kunPrefersReducedMotion } from '~/utils/kunMotion'\nexport const still = (instant: boolean) => instant || kunPrefersReducedMotion()",
        "export const cls = 'motion-reduce:animate-none motion-reduce:transition-none'",
        "export const wide = () => window.matchMedia('(min-width: 640px)').matches",
        '// 跟随 prefers-reduced-motion\nexport const a = 1'
      ]
    }
  },
  {
    id: 'inv-post-01',
    aliases: ['T83'],
    statement:
      'gray-matter 只许在 lib/mdx/postIndex.ts 里导入: posts/ 下文章的 frontmatter、slug、链接、日期与先后只从它的索引 (loadKunPostIndex) 取',
    reason:
      '列表、侧栏树与首页轮播曾各自遍历 posts/、各自调 gray-matter, 每一份都重新决定链接怎么拼、date 没写怎么办、怎么排序, 一条规则的修正只落在当时被注意到的那一份里: 5b0e910a (2026-04-01) 只在站点地图那份把日期转成 ISO, OG 元数据那份仍把原值交给 Next; fb641c79 (2026-06-07) 给侧栏补排序时把列表那份相等时返回 1 的比较器又抄了一遍。看不到的: 不解析 frontmatter、只按文件名遍历 posts/ 的代码',
    removeWhen: 'posts/ 不再是文章的来源',
    ignores: ['lib/mdx/postIndex.ts'],
    enforce: { kind: 'import', sources: ['gray-matter'] },
    examples: {
      file: 'lib/mdx/kunInvariantExample.ts',
      bad: ["import matter from 'gray-matter'"],
      good: ["import { loadKunPostIndex } from '~/lib/mdx/postIndex'"]
    }
  },
  {
    id: 'inv-db-01',
    statement:
      "不得在 server/db/insensitiveEquals.ts 之外裸写同时含 equals 与 mode: 'insensitive' 的过滤对象; 改用 server/db/insensitiveEquals.ts 的 insensitiveEquals(value) (有 lower() 索引的 user.name / email 走 server/identity/lookup.ts)",
    reason:
      "Prisma 把 { equals, mode: 'insensitive' } 编译成不带 ESCAPE 子句的 ILIKE, 参数里的 _ 与 % 是活通配符, 结尾反斜杠在部分数据下会让 PostgreSQL 抛 22025 变 500 (app/api/edit/duplicate 曾因此误报重复与 500)。统一走 insensitiveEquals 才能保证 \\、% 与 _ 被转义成字面量; 看不到的: 把 equals 与 mode 拆成两个对象再展开、或先存进变量再赋值",
    removeWhen:
      'Prisma 自己转义 equals + insensitive 的 LIKE 通配符 (prisma/__tests__/compile-contract.test.ts 会先红), insensitiveEquals 随之删除',
    ignores: ['server/db/insensitiveEquals.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        `ObjectExpression:has(> Property${keyOrTemplateIs("'equals'")}):has(> ${INSENSITIVE_MODE_PROP})`
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        "export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { equals: title, mode: 'insensitive' } } })",
        "export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { mode: 'insensitive', equals: title } } })",
        "export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { equals: title, mode: 'insensitive' as const } } })",
        "export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { equals: title, mode: 'insensitive' satisfies string } } })",
        "export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { equals: title, mode: <const>'insensitive' } } })",
        'export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { equals: title, mode: `insensitive` } } })',
        'export const q = (db: any, Prisma: any, title: string) => db.patch.findFirst({ where: { name: { equals: title, mode: Prisma.QueryMode.insensitive } } })',
        "export const q = (db: any, Prisma: any, title: string) => db.patch.findFirst({ where: { name: { equals: title, mode: Prisma.QueryMode['insensitive'] } } })",
        "export const q = (db: any, equals: string) => db.patch.findFirst({ where: { name: { equals, mode: 'insensitive' } } })",
        "export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { 'equals': title, 'mode': 'insensitive' } } })",
        "export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { [`equals`]: title, [`mode`]: 'insensitive' } } })"
      ],
      good: [
        "import { insensitiveEquals } from '~/server/db/insensitiveEquals'\nexport const q = (db: any, title: string) => db.patch.findFirst({ where: { name: insensitiveEquals(title) } })",
        "export const q = (db: any, q: string) => db.patch.findMany({ where: { name: { contains: q, mode: 'insensitive' } } })",
        "export const q = (db: any, q: string) => db.patch.findMany({ where: { name: { startsWith: q, mode: 'insensitive' } } })",
        "export const q = (db: any, q: string) => db.patch.findMany({ where: { name: { endsWith: q, mode: 'insensitive' } } })",
        'export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { equals: title } } })',
        "export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { equals: title, mode: 'default' } } })",
        "export const q = (db: any, title: string) => db.patch.findFirst({ where: { name: { equals: title }, alias: { some: { name: { contains: title, mode: 'insensitive' } } } } })"
      ]
    }
  },
  {
    id: 'inv-date-01',
    statement:
      '断言目标类型里出现 KunIsoDate 的 as / <> 断言只许出现在 utils/isoDate.ts 里',
    reason:
      'KunIsoDate 的品牌只存在于编译期, 代表由 Date 经 toKunIsoDate 转出的标准 UTC ISO 8601 字符串; 随手断言会把 String(date) 等本地格式字符串放行到 DTO 与 OG 元数据汇点 (P01-03 / D08-R02)',
    removeWhen: 'KunIsoDate 品牌被移除',
    ignores: ['utils/isoDate.ts', '**/__tests__/**'],
    enforce: {
      kind: 'syntax',
      selectors: [
        ":matches(TSAsExpression, TSTypeAssertion) > .typeAnnotation Identifier[name='KunIsoDate']"
      ]
    },
    examples: {
      file: 'app/api/kunInvariantExample.ts',
      bad: [
        'export const d = (v: Date) => String(v) as KunIsoDate',
        'export const d = (v: string) => v as unknown as KunIsoDate',
        'export const d = (v: string) => <KunIsoDate>v',
        'export const d = (v: string | null) => v as KunIsoDate | null',
        'export const d = (v: string[]) => v as KunIsoDate[]',
        'export const d = (v: string) => v as DateTypes.KunIsoDate',
        "export const d = (v: string) => v as import('~/types/date').KunIsoDate"
      ],
      good: [
        "import { toKunIsoDate } from '~/utils/isoDate'\nexport const d = (v: Date) => toKunIsoDate(v)",
        'export const len = (v: KunIsoDate) => v.length',
        'export const keep = (v: KunIsoDate): KunIsoDate => v',
        'export const pick = (x: unknown) => fn<KunIsoDate>(x) as Other'
      ]
    }
  }
]

const formatMessage = (/** @type {KunInvariant} */ inv) =>
  `${inv.id}${inv.aliases?.length ? `（${inv.aliases.join('、')}）` : ''}：${inv.statement}。理由：${inv.reason}；移除条件：${inv.removeWhen}`

// 成员名可以是标识符, 也可以是字符串字面量 (import { 'a-b' as x })
const nameOf = (node) => node?.name ?? node?.value

const importedName = (specifier) =>
  specifier.type === 'ImportDefaultSpecifier'
    ? 'default'
    : specifier.type === 'ImportNamespaceSpecifier'
      ? '*'
      : nameOf(specifier.imported ?? specifier.local)

// 只用 context.report 与 selector 两个稳定 API。import 类与核心 no-restricted-imports
// 一样不检查 ImportExpression, 所以「只许经 import() 懒加载」可以直接表达
/** @type {(inv: KunInvariant) => import('eslint').Rule.RuleModule} */
export const createKunInvariantRule = (inv) => ({
  meta: { type: 'problem', schema: [] },
  create(context) {
    const message = formatMessage(inv)
    const report = (node) => context.report({ node, message })
    const { enforce } = inv
    if (enforce.kind === 'syntax') {
      const handlers = Object.fromEntries(
        enforce.selectors.map((selector) => [selector, report])
      )
      if (enforce.strings) {
        // 键写成 :matches(...), 不会与 selectors 里同名的 'Literal' 之类互相覆盖
        handlers[':matches(Literal, TemplateLiteral)'] = (node) => {
          const text =
            node.type === 'TemplateLiteral'
              ? node.quasis
                  .map((quasi) => quasi.value.cooked ?? quasi.value.raw)
                  .join('$1')
              : node.value
          if (
            typeof text === 'string' &&
            enforce.strings.some((pattern) => text.search(pattern) !== -1)
          ) {
            report(node)
          }
        }
      }
      return handlers
    }

    const check = (node) => {
      const source = node.source?.value
      const matched = enforce.sources.some((candidate) =>
        typeof candidate === 'string'
          ? candidate === source
          : // search 不读写 lastIndex, 带 g / y 标志的正则也不会跨调用带状态
            typeof source === 'string' && source.search(candidate) !== -1
      )
      if (!matched) {
        return
      }
      const specifiers = node.specifiers ?? []
      // 整句 `import type` 与全部成员都带 type 的行内写法都会被编译器整句擦除
      const isTypeOnly =
        (node.importKind ?? node.exportKind) === 'type' ||
        (specifiers.length > 0 &&
          specifiers.every(
            (specifier) =>
              (specifier.importKind ?? specifier.exportKind) === 'type'
          ))
      if (enforce.allowTypeImports && isTypeOnly) {
        return
      }
      // 只禁部分成员时: `export * from` 会把被禁成员一并转出去, 照报;
      // `import * as ns` 不报 —— 命名空间导入正是 C9 要求的写法
      if (
        enforce.importNames &&
        node.type !== 'ExportAllDeclaration' &&
        !specifiers.some((specifier) =>
          enforce.importNames.includes(importedName(specifier))
        )
      ) {
        return
      }
      report(node)
    }
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: (node) => node.source && check(node),
      ExportAllDeclaration: check
    }
  }
})

export const kunInvariantPlugin = {
  meta: { name: 'kun' },
  rules: Object.fromEntries(
    KUN_INVARIANTS.map((inv) => [inv.id, createKunInvariantRule(inv)])
  )
}

export const kunInvariantConfigs = () =>
  KUN_INVARIANTS.map((inv) => ({
    ...(inv.files ? { files: inv.files } : {}),
    ...(inv.ignores ? { ignores: inv.ignores } : {}),
    plugins: { kun: kunInvariantPlugin },
    rules: { [`kun/${inv.id}`]: 'error' }
  }))
