import {
  calledMethod,
  collectionModel,
  kunTypeServices,
  readContractModels,
  unionMembers
} from './prismaTypes.mjs'

// 类型感知 lint 子集 (T40 门控片 G1): 这里的规则要 TypeScript 的类型信息才判断得了,
// 仓库里其余规则都只看语法。
//
// 为什么留这几条:
// - 没人等的 Promise: 失败没有人接, 事务里还可能在提交之后才发出。取反的条件 `if (!异步检查())`
//   恒为假, tsc 自己不报 (TS2801 只管不取反的写法)
// - Prisma 的一部分查询是惰性的 (.all()、createAll / updateAll / deleteAll、query(…)): 不取用就
//   不会发出, 而 mock 掉 prisma 的单测照样通过
// - 对有隐藏列的表漏写 select, 要到执行时才被客户端拒绝; kunRequired 套在可空的关系上, 类型不再
//   提醒那个 null。这两件事在结果类型与 contract 里都看得见
// 这几类只有类型感知的 lint 看得见。
//
// 代价 (2026-11-27 实测, 1643 个文件, 本机 16 GB): 全仓 lint 约 23 秒 → 38 秒 (建 program
// 约 5 秒, no-floating-promises 约 7 秒, no-misused-promises 约 3 秒), 内存峰值约 1.2 GB →
// 3.7 GB。堆上限 2 GB 能跑完 (慢), 1.5 GB 崩; Node 的默认上限随物理内存缩小, 内存不到 16 GB 的
// 机器要加 NODE_OPTIONS=--max-old-space-size=3072 (按默认算法推算, 没在小内存机器上实测)。
// --concurrency 帮不上忙: 每个线程各建一份 program。
//
// 同一次实测里没有采用的三条 (新增类型感知规则之前先这样逐条测一遍命中):
// - await-thenable: 存量 5 条全是有意把同步值与 Promise 混在一起 await (4 条是交给
//   Promise.all* 的数组, 1 条是测试里逐个 await 同步与异步混排的步骤), 规则没有选项可调
// - no-unnecessary-type-assertion: 51 条里没有真问题, 而它把「在 X | undefined 上补可选属性」
//   的断言判成多余, 全仓 --fix 之后 tsc 报 13 处错 (lib/oidc/siteLogout.ts 等 8 个文件)
// - no-unsafe-return: 114 条里 98 条在测试文件里, 非测试的没有现成的故障路径
//
// 类型服务由下面的 kunTypeAwareConfigs() 打开。lint/kunInvariants.mjs 里按类型认 Prisma 写入的几条
// (enforce.prisma) 也靠它, 所以这一块不能单独摘掉: 摘掉之后那几条一运行就抛错。
//
// 不直接依赖 typescript-eslint: 规则按名字引用 eslint-config-next/typescript 已经注册的
// 插件, 自己再注册一份会撞上 "Cannot redefine plugin"; 也不用 configs.*TypeChecked
// (一次带进几十条规则)。
//
// 类型服务只认 tsconfig.json 收进来的文件: TS 的 ** 不进点目录, 放在点目录里的 .ts
// (如 app/.well-known/…) 要先写进 tsconfig 的 include, 否则 lint 报 "was not found by the
// project service"。

/** @typedef {import('eslint').Linter.Config} KunLintConfig */

const TS_FILES = ['**/*.ts', '**/*.tsx']

/** @typedef {import('typescript').Type} Type */

// Prisma 的惰性结果 (AsyncIterableResult): 被 await、逐行迭代或调 toArray() / first() 时才发出语句。
// 它不是 Promise, no-floating-promises 看不见; 写成 void 同样不执行
/** @type {import('eslint').Rule.RuleModule} */
const kunNoIdleQuery = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      idle: '这条查询是惰性的, 没人取用就不会执行, 写 void 也一样。要 await; 不等结果就接 .toArray().catch(…) (事务里只能 await, 否则可能在提交之后才发出)'
    }
  },
  create(context) {
    const services = kunTypeServices(context)
    const reportIdle = (expression) => {
      const isLazy = unionMembers(services.getTypeAtLocation(expression)).some(
        (type) => type.getSymbol()?.getName() === 'AsyncIterableResult'
      )
      if (isLazy) {
        context.report({ node: expression, messageId: 'idle' })
      }
    }
    return {
      ExpressionStatement: (node) => reportIdle(node.expression),
      "UnaryExpression[operator='void']": (node) => reportIdle(node.argument)
    }
  }
}

// 只能点名读取的表。与 prisma/columnPolicy.ts 的 KUN_HIDDEN_COLUMNS 是同一份名单
// (lint 的配置导入不了带路径别名的 .ts), 由 lint/__tests__/kunTypeAware.test.ts 核对
export const KUN_GUARDED_MODELS = ['user', 'oidc_client', 'shop_code']

// 取回行的终结方法
const ROW_TERMINALS = new Set([
  'all',
  'first',
  'firstOrThrow',
  'create',
  'createAll',
  'updateFirst',
  'updateAll',
  'deleteFirst',
  'deleteAll',
  'upsert'
])

// 对有隐藏列的表整行读取 (没写 select, 或 include 进来的关系没写), 执行时会被
// prisma/hiddenColumnGuard.ts 拒绝。tsc 不报, mock 掉 prisma 的单测也未必走得到, 这里在结果类型上看
/** @type {import('eslint').Rule.RuleModule} */
const kunNoWholeRow = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      wholeRow:
        '取回的 {{path}} 是整行, 而 {{model}} 有不该离开数据访问层的列, 执行时会被拒绝。写 .select(…) 点名要读的列 (关系写在 include 的回调里); 只要影响行数就用 updateAndCount / deleteAndCount / createAndCount'
    }
  },
  create(context) {
    const services = kunTypeServices(context)
    const checker = services.program.getTypeChecker()

    /** @type {(type: Type) => Type[]} */
    const rowsIn = (type) =>
      unionMembers(type).flatMap((member) => {
        const element = checker.isArrayLikeType(member)
          ? member.getNumberIndexType()
          : undefined
        return element ? rowsIn(element) : [member]
      })

    /** @type {(type: Type, model: string, path: string, node: import('estree').Node) => { model: string, path: string } | undefined} */
    const findWholeRow = (type, model, path, node) => {
      const { fields, relations } = readContractModels()[model]
      for (const row of rowsIn(type)) {
        const names = new Set(
          checker.getPropertiesOfType(row).map((property) => property.getName())
        )
        if (
          KUN_GUARDED_MODELS.includes(model) &&
          Object.keys(fields).every((column) => names.has(column))
        ) {
          return { model, path }
        }
        for (const [relation, { to }] of Object.entries(relations)) {
          if (!names.has(relation)) {
            continue
          }
          const related = checker.getTypeOfSymbolAtLocation(
            checker.getPropertyOfType(row, relation),
            services.esTreeNodeToTSNodeMap.get(node)
          )
          const found = findWholeRow(
            related,
            to.model,
            `${path}.${relation}`,
            node
          )
          if (found) {
            return found
          }
        }
      }
      return undefined
    }

    return {
      CallExpression(node) {
        if (!ROW_TERMINALS.has(calledMethod(node))) {
          return
        }
        const model = collectionModel(
          checker,
          services.getTypeAtLocation(node.callee.object)
        )
        const result = checker.getAwaitedType(services.getTypeAtLocation(node))
        const found =
          model && result && findWholeRow(result, model, model, node)
        if (found) {
          context.report({ node, messageId: 'wholeRow', data: found })
        }
      }
    }
  }
}

// kunRequired 把关系上的 | null 从结果类型里去掉。只有外键非空的多对一关系当得起:
// 套在可空的关系上, 类型说一定有, 运行时读到 null
/** @type {import('eslint').Rule.RuleModule} */
const kunRequiredRelation = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      optional:
        '{{model}}.{{relation}} 可能没有对应的行, 不能套 kunRequired: 去掉它, 在用到的地方处理 null',
      misplaced:
        "kunRequired 只写在 .include('关系', (回调参数) => kunRequired(…)) 里: 离开 include 就核对不了这个关系是否必有"
    }
  },
  create(context) {
    const services = kunTypeServices(context)
    const checker = services.program.getTypeChecker()
    return {
      "CallExpression[callee.name='kunRequired']"(node) {
        const callback = node.parent
        const include = callback.parent
        const [relation, given] = include?.arguments ?? []
        if (
          callback.type !== 'ArrowFunctionExpression' ||
          calledMethod(include) !== 'include' ||
          given !== callback ||
          typeof relation?.value !== 'string'
        ) {
          context.report({ node, messageId: 'misplaced' })
          return
        }
        const model = collectionModel(
          checker,
          services.getTypeAtLocation(include.callee.object)
        )
        const declared = readContractModels()[model]?.relations[relation.value]
        if (declared?.nullable !== false) {
          context.report({
            node,
            messageId: 'optional',
            data: { model: String(model), relation: relation.value }
          })
        }
      }
    }
  }
}

/** @type {NonNullable<KunLintConfig['rules']>} */
const TYPE_AWARE_RULES = {
  // 没被 await、没接 .catch、也没写 void 的 Promise
  '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: true }],
  // 把 async 函数交给不等它的位置 (forEach(async …)、返回 void 的回调参数); 拿 Promise 当条件。
  // attributes: false 是所有 JSX 属性都不查, 不只是 onPress 这类事件属性, 自定义组件的回调 prop
  // (onSuccess、onImageComplete …) 也在内: 实测 125 处, 其中 96 处是 onPress, 没有按属性名
  // 豁免的选项
  '@typescript-eslint/no-misused-promises': [
    'error',
    { checksVoidReturn: { attributes: false } }
  ],
  'kun-typed/no-idle-query': 'error',
  'kun-typed/no-whole-row': 'error',
  'kun-typed/required-relation': 'error'
}

export const KUN_TYPE_AWARE_RULE_NAMES = Object.keys(TYPE_AWARE_RULES)

/**
 * @param {string} tsconfigRootDir tsconfig.json 所在目录 (仓库根)
 * @returns {KunLintConfig[]}
 */
export const kunTypeAwareConfigs = (tsconfigRootDir) => [
  {
    files: TS_FILES,
    plugins: {
      'kun-typed': {
        meta: { name: 'kun-typed' },
        rules: {
          'no-idle-query': kunNoIdleQuery,
          'no-whole-row': kunNoWholeRow,
          'required-relation': kunRequiredRelation
        }
      }
    },
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir }
    },
    rules: TYPE_AWARE_RULES
  }
]

// lintText 喂进来的路径不在磁盘上时 (lint/__tests__/kunInvariants.test.ts 的样例路径多数是
// 虚构的), 类型服务找不到文件, 解析直接失败, 别的规则一条也跑不了。只测不用类型信息的
// 规则时把这一块追加在配置末尾
/** @type {KunLintConfig} */
export const kunWithoutTypeInfo = {
  files: TS_FILES,
  languageOptions: { parserOptions: { projectService: false } },
  // kunInvariants 里按类型执法的几条看到它就跳过那一部分 (没有类型信息又没有它时抛错)
  settings: { kunWithoutTypeInfo: true },
  rules: Object.fromEntries(
    KUN_TYPE_AWARE_RULE_NAMES.map((rule) => [rule, 'off'])
  )
}
