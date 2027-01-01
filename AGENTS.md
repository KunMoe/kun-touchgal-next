# Repository Guidelines

## 项目概览

TouchGal（`kun-touchgal-next`）是一个基于 Next.js 16 App Router 的 Galgame 文化社区站点。主栈为 React 19、TypeScript strict、react-aria（`components/ui/` 的原语层）与 Tailwind CSS v4、Prisma 8 + PostgreSQL、Redis、S3。Meilisearch 是可选的搜索召回后端：列表与卡片以 PostgreSQL 为准，它没启用或自身故障时换到 basic 引擎（Prisma 实现）。包管理器是 pnpm，项目为 ESM。

## 分主题的规则（`.claude/rules/`）

各主题的约定都在 `.claude/rules/`，每条只写在那里一处；这份文件只有全局的几条和清单。**改下列东西之前先读对应的那份。** Claude Code 用 Read / Edit / Write（或单文件的 `cat`）碰到规则 `paths` 里的文件时会自动加载；别的工具，以及 `sed -i`、管道一类的命令不会，要自己去读。

- 数据库与搜索
  - [transactions-and-locks.md](.claude/rules/transactions-and-locks.md)：写或改任何事务、行锁、通告锁（Claude Code 每个会话都加载）
  - [database-queries.md](.claude/rules/database-queries.md)：写 Prisma 查询、原生 SQL、分页；读写有隐藏列的表；mock `~/prisma/index`
  - [database-schema.md](.claude/rules/database-schema.md)：改 `prisma/schema`、写迁移、加表间引用、把已有库接入迁移台账
  - [database-pool.md](.claude/rules/database-pool.md)：改连接池、PM2 实例数、库的会话参数，或新增进程级单例
  - [database-tests.md](.claude/rules/database-tests.md)：写 `*.sql.test.ts` / `*.db.test.ts`；升级 `prisma`、`@prisma/*` 或 `pg`
  - [search-query.md](.claude/rules/search-query.md)：改作品列表、标签页、会社页、关键词搜索的查询与排序
  - [search-index.md](.claude/rules/search-index.md)：改索引文档、出箱、对账、索引定义、索引文本
  - [search-engine-upgrade.md](.claude/rules/search-engine-upgrade.md)：换 Meilisearch 版本，重新校准相关性阈值
- 接口与服务端
  - [api-routes.md](.claude/rules/api-routes.md)：新增或修改接口、zod schema、请求体预算、proxy 与 CSRF
  - [viewer-and-permissions.md](.claude/rules/viewer-and-permissions.md)：改权限阈值、操作者参数、作品可见性、私密收藏夹
  - [admin-audit.md](.claude/rules/admin-audit.md)：新增后台写入口、写管理审计、改后台改用户
  - [cache.md](.claude/rules/cache.md)：写库后要失效缓存，或新增、放宽读缓存
  - [abuse-budgets.md](.claude/rules/abuse-budgets.md)：给写入口加或改频率预算
  - [content-and-likes.md](.claude/rules/content-and-likes.md)：改评论 / 评价 / 资源的删除、状态与响应，点赞收藏，DTO 日期
  - [content-text.md](.claude/rules/content-text.md)：从用户内容取描述、摘要、预览，改鲲补丁备注
  - [integrations.md](.claude/rules/integrations.md)：服务端发出站请求，改 VNDB 等来源的抓取
  - [jobs.md](.claude/rules/jobs.md)：新增或改定时作业、租约、cron 进程关停
  - [logging.md](.claude/rules/logging.md)：写服务端日志、登记事件
- 账号与认证
  - [auth-session.md](.claude/rules/auth-session.md)：改会话签发、解析、登出，或会话不可用时的应答
  - [auth-credentials.md](.claude/rules/auth-credentials.md)：改二次验证、TOTP、备份码、密码哈希、改邮箱台账
  - [auth-security-events.md](.claude/rules/auth-security-events.md)：写 user 的凭据或权限列、吊销会话、安全通知
  - [auth-identity.md](.claude/rules/auth-identity.md)：改登录标识符、查重、用户名规则、邮箱验证码、找回密码
  - [account-deletion.md](.claude/rules/account-deletion.md)：改删号，或新增指向 user 的外键
  - [oidc-clients.md](.claude/rules/oidc-clients.md)：改 OIDC 依赖方应用、声明与密钥
- 业务
  - [moderation.md](.claude/rules/moderation.md)：改送审、失败归因、熔断器、审核 worker
  - [mail.md](.claude/rules/mail.md)：改群发、退订、邮件版式
  - [storage-uploads.md](.claude/rules/storage-uploads.md)：改资源直传、资源链接的请求与表单、S3 对象删除或桶配置
  - [images.md](.claude/rules/images.md)：改封面、头像、图床，图片编解码或 `next/image` 配置
  - [points-and-shop.md](.claude/rules/points-and-shop.md)：改萌萌点数值、余额、流水或商店
  - [site-day.md](.claude/rules/site-day.md)：算「今天」，改每日重置、每日额度或 `UserState` 形状
  - [tickets.md](.claude/rules/tickets.md)：改创作者申请或用户反馈
  - [terms.md](.claude/rules/terms.md)：改标签 / 会社的解析、别名、查重或关联编辑器
  - [resource-taxonomy.md](.claude/rules/resource-taxonomy.md)：给资源类型、语言、平台加删值
  - [game-links.md](.claude/rules/game-links.md)：拼或解析作品页深链、站内信链接
  - [purchase-links.md](.claude/rules/purchase-links.md)：改「购买」菜单或 DLsite 推广设置
  - [game-info-modules.md](.claude/rules/game-info-modules.md)：改作品页的游戏介绍 / 游戏截图 / PV鉴赏三个模块，截图的上传与删除
- 前端
  - [ui-usage.md](.claude/rules/ui-usage.md)：写或改任何组件、页面的调用点
  - [api-contract.md](.claude/rules/api-contract.md)：前端调内部 API，或改出入参推导
  - [client-lists.md](.claude/rules/client-lists.md)：写客户端列表，改取数、补取、失败重试
  - [client-session.md](.claude/rules/client-session.md)：改客户端 store、登入登出、顶栏、未读或私信计数
  - [site-config.md](.claude/rules/site-config.md)：改外链跳转设置、跳转页或公开站点配置
  - [forms.md](.claude/rules/forms.md)：写或改表单，处理回车、校验、列表录入
  - [edit-game-form.md](.claude/rules/edit-game-form.md)：改 Galgame 建档或重写的表单与提交
  - [intro-editor.md](.claude/rules/intro-editor.md)：改简介编辑器、markdown 语法或渲染管线
  - [cropper.md](.claude/rules/cropper.md)：改封面裁剪、打码与导出尺寸
  - [captcha.md](.claude/rules/captcha.md)：改人机验证弹窗或升级 `cap-widget`
  - [rich-text.md](.claude/rules/rich-text.md)：改 `KunRichText`、它的宿主、链接去向判定
  - [video-player.md](.claude/rules/video-player.md)：改播放器、点击占位、正文样式，升级 `@videojs/react`
  - [ui-primitives.md](.claude/rules/ui-primitives.md)：改 `components/ui/`、加原语、升级 react-aria
  - [ui-overlays.md](.claude/rules/ui-overlays.md)：改弹窗、下拉、气泡、提示、自动完成、顶栏菜单
  - [ui-toast.md](.claude/rules/ui-toast.md)：改 toast 投递点、读屏播报、叠在弹窗上的浮层
  - [ui-motion.md](.claude/rules/ui-motion.md)：加动画，改「减少动态效果」入口或首页轮播
  - [ui-lazy.md](.claude/rules/ui-lazy.md)：给弹窗、用户卡接按需加载，改 `kunLazy`
  - [ui-styles.md](.claude/rules/ui-styles.md)：改 `styles/`、主题层、字体、焦点环、浏览器下限
- 页面、构建与工程
  - [pages-and-metadata.md](.claude/rules/pages-and-metadata.md)：新增页面，改 metadata、路由策略、404
  - [posts.md](.claude/rules/posts.md)：改 `posts/` 的文章与文章索引
  - [module-boundaries.md](.claude/rules/module-boundaries.md)：搬模块、跨目录复用、写 `vi.mock`
  - [env-config.md](.claude/rules/env-config.md)：加或读环境变量、改启动校验、手改线上 `.env`
  - [edge-security.md](.claude/rules/edge-security.md)：依赖客户端 IP、转发头、缓存或安全头
  - [lint-rules.md](.claude/rules/lint-rules.md)：加或改 lint 规则、动存量基线
  - [tooling.md](.claude/rules/tooling.md)：升级依赖、Node、pnpm、TypeScript
  - [testing.md](.claude/rules/testing.md)：写或跑测试、改 CI 检查
  - [deploy.md](.claude/rules/deploy.md)：发布、回滚、读退出码，改部署链或 PM2

加新约定时：

- 属于已有主题的写进那份规则；新主题另开一份，写上 `paths`，并在上面登记。不往这份文件与 `CLAUDE.md` 里加。
- lint 已经拦住的写一句加规则名，理由写在代码的文件头。
- 长度上限、`paths` 是否对得上文件、清单是否齐全，由 `__tests__/agent-rules.test.ts` 核对。

## 请求与数据流

- Server Component（`app/**/page.tsx`）→ 同目录的 `actions.ts` → `app/api/**/service.ts` 或 `server/<域>/` → Prisma / Redis / Meilisearch。需要交互时把 `initial*` 数据传给 Client Component，避免首屏重复请求。
- Client Component → `utils/kunFetch.ts` → `app/api/**/route.ts`（`kunRoute`：访问级别 → Zod 解析 → 会话与能力门）→ 对象级校验 → service → Prisma / 缓存。
- 业务错误由 handler 返回中文错误消息字符串，`kunRoute` 以 200 回出；不要假设业务错误都有非 2xx 状态。
- `proxy.ts`（Next 16 前身为 `middleware.ts`）对 `/api/*` 的写方法做 CSRF，对 `/admin`、`/user`、`/edit` 做登录保护。

## 目录

- `app/`：传输层。页面、布局、页面读取器（`actions.ts`）、Route Handler、同目录的 HTTP 动词文件与 `service.ts`。复杂查询或写入不堆在 `route.ts`。
- `server/<域>/`：与传输无关、被多个入口（路由、页面读取器、cron 任务、审核 worker、proxy、脚本）复用的服务端代码。
- `lib/`：Redis、S3、Meilisearch、OIDC、MDX、出站 HTTP、日志等不带领域的基础设施。
- `components/`：按领域分的 UI；`components/kun/` 是共享组件，`components/ui/` 是界面原语。
- `store/`：Zustand；`hooks/`：共用 hook；`utils/`：纯函数与请求封装；`constants/`、`types/`、`config/`：领域常量、DTO 与配置。
- `validations/`：接口与页面读取器共用的 Zod schema，带中文错误文案。
- `prisma/schema/`：拆分的 schema，契约生成到 `prisma/generated/`。`db/`：结构与数据变更的唯一通道。
- `scripts/`：构建、发布、迁移、搜索运维。`migration/`：人工执行的一次性数据脚本，不当作常规流程运行，也不放库的结构变更；`migration/backup/` 是它们的产物与归档，被 git 忽略。
- `posts/`：帮助文档与公告的 MDX。`public/`：静态资源，不放 `robots.txt` 与 `sitemap.xml`（会顶替路由）。
- `decision-making/`：对外公开的裁定记录。

## 命令

先复制 `.env.example` 为 `.env`，并准备 Node.js（版本取 `.node-version`）、pnpm、PostgreSQL 与 Redis。

```bash
pnpm install                   # 安装依赖；postinstall 自动生成 Prisma 契约
pnpm dev                       # Turbopack，127.0.0.1:3000（dev:webpack 切回 webpack）
pnpm build                     # 先用 TypeScript 7 做类型检查，再出 Next standalone；不要直接调 next build
pnpm test                      # 全量 Vitest
pnpm test path/to/foo.test.ts  # 只跑这个文件；路径前不加 `--`，加了会跑全量
pnpm typecheck                 # tsc --noEmit（TypeScript 7）
pnpm typecheck:ts6             # 用 TypeScript 6 再查一遍，拦只有 TypeScript 7 认识的 lib API
pnpm lint                      # eslint . 全仓；lint:fix 自动修复，lint:prune 修掉存量违规后收紧基线
pnpm format                    # Prettier 写入全仓库，仅在明确需要时运行
pnpm prisma:generate           # 由 prisma/schema 重新生成契约；跑 lint 之前要先有它
pnpm gen:api-routes            # 增删 app/api 下的 route.ts 之后重新生成 types/api/routes.gen.ts
pnpm db:new <slug>             # 改了 prisma/schema 之后生成迁移草稿（需要 KUN_DB_SCRATCH_URL）
pnpm db:snapshot               # 新增或修改迁移后重新生成 db/objects.snapshot.sql
pnpm db:migrate                # 按序执行未执行的迁移（新库从空库建起）
pnpm db:verify --prisma        # 只读校验：台账、INVALID 索引、库级对象、表结构
pnpm db:inspect                # 只读盘点一个库的实际状态
pnpm prisma:push               # 把本地库直接改成 schema 的样子；只用于本地原型
pnpm taxonomy:verify           # 只读核查库里有没有词表外的资源分类
pnpm search:setup              # 可选：起 Meilisearch、下发索引定义、全量写入（分步是 search:engine / ensure / reconcile）
```

`pnpm deploy:*`、`pnpm start`、`pnpm stop` 会改数据库、切换检出或操作 PM2，只在生产检出里用，不用于本地验证。

## 全局约定

- 代码风格由 Prettier 定：单引号、无分号、2 空格、无尾逗号、LF。不要手工重排无关代码。
- 导入统一用 `~/...` 根路径别名，类型导入用 `import type`。组件文件用 PascalCase，普通 helper 用 camelCase；内部聚合 helper 常以 `_` 开头，项目自有的 helper 与导出多带 `kun` 前缀。
- 命名里的 `game`、`Galgame`、`patch` 各有所指，由 `__tests__/patch-naming.test.ts` 扫描全部受管文件：
  - `game` / `gameId`：一条游戏条目，以及挂在它下面的评论、评价、资源、标签。库里的表、列、索引同名，不加 `@@map` / `@map`。注释与文案里叫「游戏」或「作品」，不叫「补丁」。
  - `Galgame*`：作品列表、搜索与卡片；资源分区 `'galgame'` 是「游戏本体」。
  - `patch`：只指补丁（资源分区 `'patch'`、鲲补丁）或部分更新（`patchKunUser`、表单的 `update(patch)`、HTTP `PATCH`）。
  - S3 目录 `patch/` 不改名，代码里只取 `server/storage/gameObjectDir.ts` 的 `GAME_OBJECT_DIR`。
- 依赖方向：`app/` 之外的模块不得值导入 `app/**`（`kun/inv-layer-01`）。要在 `app/` 之外复用的服务端代码搬到 `server/<域>/`，不带领域的放 `lib/`；同一次改动里改完导入方与 `vi.mock` 的目标，旧路径不留转出。
- 权限判断只走 `constants/permission.ts` 的 `can(subject, capability)`，组件里也一样，不写角色数字比较（`kun/inv-authz-01`）。
- 「今天」只从 `utils/time.ts` 的站点日取（固定 UTC+8），不写 `setHours(0, 0, 0, 0)` 一类按进程时区算的日界线。
- 默认保留 Server Component；只有 hooks、浏览器 API、Zustand 或交互式组件才加 `'use client'`。`actions.ts` 首行写 `import 'server-only'`，不写 `'use server'`（`kun/inv-server-01`：它会把导出登记成可被直接 POST 的 Server Function）。
- 没有 DI 容器：服务直接导入 `prisma`、Redis / S3 client，不新增单实现的接口或工厂。
- 不等结果的 Promise 写 `void fn()`，会 reject 的再接 `.catch`。Prisma 的 `.all()`、`createAll` / `updateAll` / `deleteAll` 与 `query(…)` 是惰性的，漏写 `await` 或只写 `void` 都根本不执行（`kun-typed/no-idle-query`）。
- 独立的查询用 `Promise.all`；有顺序约束的事务、锁与外部副作用保持顺序。
- 不要手改 `prisma/generated/`、`.next/standalone/` 或发布根（检出旁边的 `<检出目录名>-releases/`）里的任何文件；改源文件后重新生成。

## 测试与验证

- 测试框架是 Vitest，只发现 `**/__tests__/**/*.test.ts`，与实现同目录放，不用 `.spec.ts`。
- 改完先跑对应文件的测试，再跑 `pnpm typecheck`。共享服务、事务或 CI 相关的改动跑全量 `pnpm test`；路由、Next 配置、Prisma 或 standalone 的改动再跑 `pnpm build`。
- CI 依次执行 `pnpm prisma:generate`、`pnpm lint`、`pnpm typecheck`、`pnpm typecheck:ts6`、`pnpm test`，另有真 PostgreSQL 与真 Redis 的作业。
- 没有 DOM 测试层：改界面原语、浮层、表单、编辑器、播放器之后要在浏览器里冒烟，清单在对应的规则文件里。
- 真 PostgreSQL / 真 Redis 的用例（`*.db.test.ts`、`*.redis.test.ts`）在默认的 `pnpm test` 里整组跳过。没有单独实际执行过，就不要声称覆盖率、端到端验证或真库验证。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
