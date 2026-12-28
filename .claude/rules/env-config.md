---
paths:
  - 'config/env.*.ts'
  - 'config/__tests__/env.*.test.ts'
  - 'validations/env-*.ts'
  - 'validations/dotenv-check.ts'
  - 'validations/__tests__/env*.ts'
  - '.env.example'
  - 'instrumentation.ts'
  - '__tests__/instrumentation.test.ts'
---

# 环境变量

别处不读 `process.env`、不导入 `process` 模块（`kun/inv-config-01`，放行名单与看不到的写法在它的说明里；存量在 `eslint-suppressions.json`，只减不增）。

## 声明与读取

- 声明只在 `validations/env-schema.ts`，按「值在什么时候生效」分三类：public 在构建期内联，build 只给 `next.config.ts` 读（本地 A/B 的两个开关），server 是运行期每个进程从自己的环境里读、按功能分组的键。
- 新增一个环境变量：同步 `validations/env-schema.ts` 与 `.env.example`。`.env` 是启动与构建的硬性前置。
- public（`NEXT_PUBLIC_*` 与 `NODE_ENV`）只由 `config/env.public.ts` 读。这个文件会进客户端的包：只写字面的 `process.env.X`（解构与动态取键不会被内联），不导入 zod、`env-schema` 与 `env.server`。
- server 里带访问器的七组（`redis`、`auth`、`oidc`、`email`、`imageBed`、`bangumi`、`dbPool`）经 `config/env.server.ts` 的 `kunServerEnv.<组>()` 取转换后的值；类型转换与回落只写在 schema 的 transform 里。
- 其余分组（db、s3、cloudflare、indexNow、nextmoe、moderation、meili、运行期开关）的读取点原样用值，只声明、不建访问器。等某一组要加回落或类型转换，或同一个键在几处读出了不同的含义时再迁。
- 带访问器的组里还有三处直读有意没迁：`lib/crypto/secretBox.ts` 按键名读的 KEK、`server/mail/unsubscribeToken.ts` 的退订密钥、`server/render/markdownHtmlCache.ts` 拿 Redis 两个键当开关（测试靠它关缓存）。

## 用本站的地址

- `kunSiteOrigin()` 是本实例的部署源（dev 取 DEV 地址，其余取 PROD，原样不归一）：拼回到本站的链接、请求本站 API、登录跳转都用它。不要再抄 `NODE_ENV` 三元式，也不要拿 `req.url` 当基址。
- 它不是品牌的规范域 `kunMoyuMoe.domain.main`（canonical、站点地图用），测试站与镜像站上两者不同。
- `kunConfiguredSiteOrigins()` 只给 CSRF 白名单用。DEV 地址不分环境都进白名单，生产的 `.env` 里不要留摆设值。

## 访问器的行为

- 每次调用现读现解析、不缓存：测试里 `vi.stubEnv` 之后立刻生效。写在 `try` 里的读取仍放在同一个 `try` 里。
- 按组解析：一组里任何一个键不合 schema，整组的访问器都抛 `KunEnvError`（消息只有分组、键名与原因，不带取值）。测试的基线值见 `testing.md`。
- 不写 `import 'server-only'`（instrumentation、cron 与 esno 脚本不在 react-server 层），客户端引用由 `.server.ts` 后缀与边界测试拦。
- `lib/redis.ts` 在模块加载时就解析 redis 组：新的 esno 脚本把 `~/prisma/index` 或 `dotenv/config` 放在它之前导入，否则直接抛错。

## 两道校验

- 构建期是 `validations/dotenv-check.ts`，解析合并后的 `envSchema`。进程启动时是 `instrumentation.ts` 的 `register()` 最先调的 `assertServerEnv()`，解析 server 各组；它看得见构建期看不见的东西：没随产物复制的 `.env.local`、发布之后手改的 `.env`。
- 运行期的规则必须是构建期规则的子集（`validations/__tests__/env-schema.test.ts` 逐键弄坏对照）。不要给某一组单独加只在运行期生效的规则：那会让构建通过的发布起不来。public 与 build 不进运行期这道。
- 不过就记 `config.invalid`、以退出码 1 结束进程（「Ready」在这之前就打印了，看退出码）；通过时记 `config.ready`。`register()` 里其余步骤的失败记 `startup.failed` 并同样退出，新加的启动步骤写在同一个 `try` 里。
- 不要改成把错误抛给 Next：它的生产服务器不因此退出，进程一直活着、每个请求回 500，PM2 里看是 online。

## 手改线上的 `.env`

- 部署链的金丝雀先于切换跑到启动校验，写错的发布上不了线。手改发布的 `.env` 再 `pm2 reload`，以及 `pnpm deploy:rollback`，没有金丝雀：写错一个键新进程全部起不来，滚动重载会把还好的旧进程换光。
- 所以先把同样的改动写进检出的 `.env`，跑 `pnpm exec esno validations/dotenv-check.ts` 通过，再改发布里的那一份。给 PM2 加环境变量同理。
- 跑回滚的 shell 里不要导出 `.env` 里的那些键：它们会盖过发布的 `.env`，不合 schema 时目标与换回的发布都起不来。
- 枚举值写错（`KUN_GAME_DETAIL_CACHE=OFF`、`KUN_MEILISEARCH_ENABLED=1`）也算不合 schema。
