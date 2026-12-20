import { fixupConfigRules } from '@eslint/compat'
import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypescript from 'eslint-config-next/typescript'
import prettierRecommended from 'eslint-plugin-prettier/recommended'
import react from 'eslint-plugin-react'
import { kunInvariantConfigs } from './lint/kunInvariants.mjs'
import { kunTypeAwareConfigs } from './lint/kunTypeAware.mjs'

// 仓库根不直接依赖 eslint-plugin-jsx-a11y (import 不到), 从 next 的配置里已注册的那一份读推荐表
const jsxA11yRecommended = nextCoreWebVitals.find(
  (config) => config.plugins?.['jsx-a11y']
).plugins['jsx-a11y'].flatConfigs.recommended.rules

const kunConfigs = defineConfig([
  globalIgnores([
    '.next/',
    // deployBuild.ts 的暂存构建 (构建失败会残留) 与回滚备份, 内含整份源码副本
    '.next-deploy/',
    '.next-previous/',
    // Agent 隔离运行的 worktree, 每个都是完整源码副本 (eslint 不读 .gitignore)
    '.claude/',
    // gitignore 的本地工作区, 内含 perf-audit 留下的压缩包产物 (单文件 450KB), 全量 lint 会跑 10 分钟以上;
    // tsconfig 与 vitest 已同样排除, CI 的 checkout 里没有这个目录
    'docs/',
    // gitignore 的本地归档: 执行完毕、移出仓库的一次性脚本与它们的运行产物, 不再随应用代码维护;
    // tsconfig 与 vitest 同样排除, CI 的 checkout 里只有 .gitignore
    'migration/backup/',
    'node_modules/',
    'prisma/generated/',
    // 组件对照页是一个独立的小 Next 项目, 它自己的构建产物与 Next 生成的类型声明不归这里管
    // (上面的 '.next/' 只认仓库根下的那一个)
    'tools/ui-gallery/.next/',
    'tools/ui-gallery/next-env.d.ts'
  ]),
  // eslint-plugin-react / import / jsx-a11y 仍用 ESLint 10 已移除的旧 context API, 须经 fixup 桥接
  ...fixupConfigRules(nextCoreWebVitals),
  {
    // 只挂 onClick 的 div / span 不进 Tab 序列、回车与空格按不动: 剧透开关曾这样写, 纯键盘用户读不到
    // 剧透评论与剧透短评 (F05-02); 揭示开关现在只有 components/kun/SpoilerGate.tsx 一种写法。
    // jsx-a11y 由上面 next 的配置注册, 这里只开规则、不写 plugins 键 (重复注册会报 Cannot redefine
    // plugin), 选项取插件 recommended 表里的那一份。规则按 JSX 元素名判断, 只看得见原生元素;
    // 存量记在 eslint-suppressions.json 基线里, 只减不增
    files: ['**/*.{jsx,tsx}'],
    rules: {
      'jsx-a11y/no-static-element-interactions':
        jsxA11yRecommended['jsx-a11y/no-static-element-interactions'],
      'jsx-a11y/click-events-have-key-events':
        jsxA11yRecommended['jsx-a11y/click-events-have-key-events']
    }
  },
  js.configs.recommended,
  ...fixupConfigRules([react.configs.flat.recommended]),
  ...fixupConfigRules(nextTypescript),
  prettierRecommended,
  {
    settings: {
      'import/ignore': ['node_modules'],
      react: {
        version: 'detect'
      }
    },
    rules: {
      'react/react-in-jsx-scope': 'off',
      // 格式选项以 .prettierrc.json 为单一事实源, eslint-plugin-prettier 会自行解析
      'prettier/prettier': 'error',
      'no-debugger': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      // 服务端日志只经 lib/log.server.ts 的 kunLog (T38): 事件先登记, 级别、节流与允许写出的字段由
      // 登记表决定。放行的目录见下面的 override; 客户端还没有出口, 个别点写显式 disable 并注明原因
      'no-console': 'error',
      // 注释里的零宽字符是保留词体系的示例, 模板串里的全角空格是中文报表缩进, 均非笔误
      'no-irregular-whitespace': [
        'error',
        { skipComments: true, skipTemplates: true }
      ],
      // ESLint 10 recommended 新增; 存量代码为「let 初始值 + 分支覆盖」风格, 维持升级前基线
      'no-useless-assignment': 'off',
      'sort-imports': 'off',
      // 338347dc 抽 service 后 route 层残留死导入至今无门禁 (8-20 #43)
      // 存量 26 条为本地 schema 只喂 z.infer 与组件未用 state, 清完后升 error
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrors: 'none',
          ignoreRestSiblings: true
        }
      ],
      '@typescript-eslint/no-empty-object-type': 'off',
      '@next/next/no-img-element': 'off',
      'react-hooks/exhaustive-deps': 'off',
      // eslint-plugin-react-hooks v7 新增的编译器规则, 对存量代码大面积报错, 维持升级前基线
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/incompatible-library': 'off',
      'react-hooks/immutability': 'off'
    }
  },
  {
    // 命令行脚本、迁移、.env 预检与测试的输出本来就是给人看的 console, 不走 kunLog
    files: [
      'scripts/**',
      'migration/**',
      'validations/dotenv-check.ts',
      '**/__tests__/**'
    ],
    rules: {
      'no-console': 'off'
    }
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        require: 'readonly',
        module: 'writable',
        __dirname: 'readonly'
      }
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off'
    }
  },
  // 要类型信息的那几条规则 (漏写 await 的 Promise 等) 与它们的代价、摘除办法见 lint/kunTypeAware.mjs
  ...kunTypeAwareConfigs(import.meta.dirname),
  // 跨文件承重不变量 (C9 zod 命名空间导入、C19 bprogress 子路径等) 在 lint/kunInvariants.mjs
  // 逐条登记为 kun/inv-*。不要在本文件新增核心 no-restricted-imports / no-restricted-syntax
  // 块: 同名规则带选项即整体替换, 会静默关掉别处登记的禁令
  ...kunInvariantConfigs(),
  // 未使用的 eslint-disable 指令同样报 error: 这类报告没有 ruleId, 进不了抑制基线,
  // 出现就必须删掉
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'error'
    }
  }
])

// 闸门二值化 (T40): 每条规则只能是 error 或 off。warn 不阻塞 CI, 存量从 241 涨到 293
// 没有任何闸门察觉; 升为 error 后存量记入 eslint-suppressions.json 基线 (只减不增),
// 新增即红。逐个 config 对象改写即可: 后出现的 'off' 仍然覆盖前面被升上来的 error
const kunBinarizeSeverity = (configs) =>
  configs.map((config) => {
    if (!config.rules) {
      return config
    }
    const rules = Object.fromEntries(
      Object.entries(config.rules).map(([name, value]) => {
        const severity = Array.isArray(value) ? value[0] : value
        if (severity !== 'warn' && severity !== 1) {
          return [name, value]
        }
        return [
          name,
          Array.isArray(value) ? ['error', ...value.slice(1)] : 'error'
        ]
      })
    )
    return { ...config, rules }
  })

export default kunBinarizeSeverity(kunConfigs)
