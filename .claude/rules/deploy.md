---
paths:
  - 'scripts/deploy*.ts'
  - 'scripts/release/**'
  - 'scripts/prebuild.ts'
  - 'scripts/postbuild.ts'
  - 'ecosystem.config.cjs'
  - '.node-version'
  - 'app/api/health/route.ts'
  - '.github/workflows/build.yml'
---

# 发布与回滚

`pnpm deploy:install`、`deploy:build`、`deploy:rollback`、`pnpm start` / `pnpm stop` 会改数据库、切换检出或操作 PM2，只在生产检出里跑，不用于普通的本地验证。前半份讲怎样发布与回滚，「改部署链」以下是给改这条链的代码的人看的。写迁移看 `database-schema.md`；手改线上的 `.env` 看 `env-config.md`。

## 发布的样子

- 在线进程跑在检出之外：发布根是检出旁边的 `<检出目录名>-releases/`，`releases/<id>/` 是一次构建的整个 standalone，`current` 软链指向在线的那一个。id 是 UTC 时刻加提交的前 7 位。
- 在线进程不读检出里的任何文件，每个发布带着自己的 `.env`。没有 `current` 时 `ecosystem.config.cjs` 回退到检出里的旧构建 `.next/standalone`；首次切换没过闸门也靠这一支，检出里旧的 `.next` 等发布布局跑稳之后可以删。

## 发布：`pnpm deploy:build [ref]`

- 在 tmux / screen 里跑：停与起之间 SSH 断开，部署进程随终端退出，线上就停在没起来的状态。
- 检出必须干净（`git status --porcelain` 为空）。不给 ref 是 `git pull --ff-only`；给了就切到那个版本的分离 HEAD，分支名按 `origin/<分支>` 解析。之后不给 ref 的部署要先 `git switch main`。
- 部署链不看 CI 的结果，没过 CI 的版本不要发布。
- 依次是：更新检出 → 校验 `.env` 与 shell 的 Node → 按锁文件安装 → pre 迁移与库校验 → 构建与自检 → 组装 → 金丝雀 → 切换与健康闸门 → post 迁移与收尾校验。切换之前任何一步失败，线上一直没停。
- 没有待执行的 post 迁移时，构建之前做全量的 `db:verify --prisma`；有的话只查台账、INVALID 索引与新表新列是否已存在。因此新表、新列必须写在 pre 迁移里，写进 post 会让部署在构建之前被挡下；其余差异到切换之后的收尾校验才报出来。
- 切换没过闸门会自动换回上一版。闸门之后还观察 30 秒，观察期之外才崩的进程发现不了。
- 部署脚本在更新检出之前执行的部分仍是旧版本的，改它要到再下一次发布才生效。

## 退出码

- 0：全部通过。
- 1：切换之前中止，或切换没过闸门、已自动换回上一版。线上的构建没有变化。
- 2：新构建已上线，但 post 迁移失败或收尾校验不通过，不回滚构建。按输出处理后单独重跑 `pnpm db:migrate --phase post` 与 `pnpm db:verify --prisma`。
- 3：切换没过闸门，换回上一版也没做成，线上可能没有在服务。立刻看 `pm2 ls`、`pnpm deploy:list` 与 `/api/health`。

## 回滚：`pnpm deploy:rollback [id]`

- 不重新构建，走同样的停 → 换 → 起 → 闸门，中断几秒，约半分钟返回。不给 id 时回到比在线更早、上线过且没被回滚过的最新发布；给了 id 时盘上的任何发布都可以。退出码 0 成功，1 没换成（已切回原来的），3 切回原来的也没做成。
- `pnpm deploy:list` 列出盘上的发布与状态（上线过 / 被回滚 / 没上线 / 上线未确认）。保留最新 3 个上线过的发布。
- 只对与库兼容的版本安全：中间执行过的 post 迁移如果删了列、加了约束，旧代码会出错。回滚之前看一眼这期间的迁移。
- 换回去的不只是代码：目标自带的 `.env` 一起回来，轮换过的密码、改过的开关会变回旧值。命令列出不同的键名，只提醒不拦；而闸门只看 `/api/health`，连不上库的发布也过得了。
- 看到提醒就打开 `/sitemap.xml` 确认库连得上，Redis、S3、邮件的键各自试一次。要用新值就改目标发布的 `.env` 再 `pnpm start`；同目录的 `.env.production` 与 shell 里导出的同名变量会盖过它。
- 回滚用的是检出里当前的 `ecosystem.config.cjs` 与 `package.json` 的 `start` / `stop`：改 app 名字或端口的那一版要格外小心。
- `deploy:build` 与 `deploy:rollback` 之间没有互斥，不要同时跑。

## 不要手工做的事

- 不要手工改 `current`：它只在 PM2 的两个 app 都删掉之后切换，进程在跑时换就是新旧混跑。
- 不要在生产检出里手工 install、删 `.next` 来补部署，也不要绕过 `pnpm build` 的 prebuild / postbuild 部署裸的 `.next/standalone`。
- 不要在已上线的环境跑 `pnpm deploy:install`：它是新环境的入口，执行不分阶段的迁移，会让 post 迁移赶在新构建之前。已上线的环境更新依赖就是 `pnpm deploy:build`。
- prebuild 见到 `public/robots.txt` 或 `public/sitemap.xml` 就拒绝构建。退回到由构建生成站点地图的旧版本再升回来时，会留下不受 git 跟踪的 `public/sitemap.xml`，要手动删掉。

## PM2 拓扑（`ecosystem.config.cjs`）

各个数值的实测与理由在它的注释里，下面几条都由 `scripts/release/__tests__/ecosystem.test.ts` 钉住。连接池预算见 `database-pool.md`，日志选项见 `logging.md`，cron 的关停见 `jobs.md`。

- 两个 app 都设 `exp_backoff_restart_delay: 100`。不要去掉、不要调得太小，也不要调低 `max_restarts`：没有退避时端口只被占几秒，全站就标成 errored、停到人工恢复。
- web 的 V8 堆上限写在 `node_args`，比 `max_memory_restart` 低 1 GB。不要挪到 `env` 的 `NODE_OPTIONS`：cluster 模式下不生效。
- web 的 `kill_timeout` 是 30 秒，不要删：PM2 默认 1.6 秒就 SIGKILL，编码封面一类的请求会被切断、回 502。

## 进程起不来时

- 起不来的进程不停在 errored，而是在 `waiting restart` 与 `online` 之间来回：看 `pm2 ls` 的重启次数，不能只看状态。
- 等待重启期间 `pnpm start` 不起作用（逐个报「Process N not found」，退出码仍是 0），要立刻拉起先 `pnpm stop`。
- 端口被短暂占住时部署会判失败，换回上一版也可能报没通过（退出码 3），占用消失之后进程自己恢复：先看 `/api/health` 再动手。

## 换 Node 版本

- 改 `.node-version` 并提交，在装好新版本的 shell 里部署：守护进程常驻，部署发现版本不符会自动重启它。PM2 还管着别的应用时不自动杀守护进程，判失败并回滚。
- 用 `pm2 startup` 生成过 systemd unit 的要重新生成，unit 里写死了 PATH。

## CI 的构建

- `.github/workflows/build.yml` 在 Linux 上跑生产构建与产物自检，PR、手动触发与推标签时跑，不挂 push main。检查类的 job 见 `testing.md`。

## 改部署链：编排（`scripts/deployChain.ts`）

各阶段为什么这样做，多数写在对应文件的文件头，改之前先读。

- 顺序：检出干净 → 更新检出 → 校验 `.env` → 核对 shell 的 Node 与文件系统 → `pnpm install --frozen-lockfile` → pre 迁移 → 库校验 → `prisma:generate` → 构建 → 组装 → `search:ensure --phase pre` → 金丝雀 → 切换 → post 迁移 → `db:verify --prisma` → 搜索收尾。
- 不让 Prisma 改库：没有 `prisma db update`，也不跑 `prisma:push`，库的结构只由迁移推进。
- 检出更新后提交号变了，就在 install 之后用原来的参数新起一个 `pnpm deploy:build` 接着跑（`scripts/release/relaunch.ts`）：内存里的脚本是旧版本，拿旧的规则查新构建会把好的版本拦下。新进程不再更新检出，只核对 HEAD，所以至多换一次；退出码原样带回。`KUN_DEPLOY_RESUME_SHA` 只在两个进程之间传，不是配置项。
- `.env` 的校验只在检出没变的那个进程里做，用动态导入。不要改回 `deployBuild.ts` 顶部的静态导入：会在更新检出之前按旧规则校验，新版本不再要的键从 `.env` 里删掉之后部署就一直停在那里。

## 改部署链：发布布局（`scripts/release/layout.cjs`）

- 发布根必须与检出在同一个文件系统：发布靠 rename 移进来，旧静态资源靠硬链接带过去。
- 发布不放在检出里面：standalone 里缺的模块会沿目录向上，被检出的 `node_modules` 悄悄补上。

## 改部署链：构建与自检

- 命令是 `nice -n 10 pnpm build`，构建目录 `.next-deploy`，类型检查照做。不注入 `KUN_DEPLOY_BUILD_SKIP_CHECKS`，它与 `KUN_NEXT_DIST_DIR` 是本地 A/B 用的。
- `KUN_DATABASE_URL` 换成连不上的地址：构建期一旦查库就在这里失败，不会连上生产库抢连接。
- postbuild 复制 `public/` 与 `.next/static/`，再跑 `scripts/release/verify.ts` 的 `verifyRelease`。每一次 `pnpm build`（含 CI）都查，不通过构建就失败：
  - 必需的运行期文件都在，文章与检出逐篇相同（见 `posts.md`）；
  - 软链没有悬空，也没有指出 standalone；
  - 每个外部包都能在解析守卫 `guard.mjs` 下加载，没有解析到 standalone 之外；
  - 客户端分块里没有该裁掉的 react-aria 字典。

## 改部署链：组装（`scripts/release/assemble.ts`）

- 往发布自己的 `.env` 末尾追加 `KUN_RELEASE_ID` 与 `KUN_RELEASE_SHA`（`/api/health` 与日志读它们），不写进 PM2 的环境变量：`pm2 resurrect` 用旧 dump 起来时也要报得对。
- 自己构建的静态资源记进 `static-own.txt`，再把仍在盘上的旧发布各自构建的硬链接进来，从不覆盖。部署前打开的页面懒加载旧 chunk，在最近几个发布之内不会 404，更早的仍会。

## 改部署链：金丝雀（`scripts/release/smoke.ts`）

- 在备用端口上从发布目录起 `node server.js`，带解析守卫、`KUN_ENABLE_CRON=false`。环境变量只给 ecosystem 里不跑 cron 的那个 app 的几项，其余读发布自己的 `.env`。先等 `/api/health` 回这个发布的 id，再逐个请求 `KUN_DEFAULT_SMOKE` 与上一个发布的一个 chunk。
- `KUN_DEFAULT_SMOKE` 只放只读的 GET，不放会计浏览量的详情页。缓存热时 `/` 碰不到库，碰库靠 `/sitemap.xml`（每个进程自己回源）。
- 不通过就删掉这个发布，以退出码 1 中止。
- 它与线上的旧代码共用 Redis：缓存的值换了形状必须同时换键（加版本段），否则旧代码会读到新形状，切换之后新代码也会读到旧形状。
- 越界解析的豁免只有 `KUN_EXPECTED_GUARD_ESCAPES`（`verify.ts`）里 Next 自己吞掉的那一项，升级 Next 后核对。
- 交给 PM2 的环境变量由 `scripts/release/canaryInputs.ts` 的 `kunPm2Env` 剔除检出 `.env` 的键与 `KUN_RELEASE_*`：在线进程只从发布自己的 `.env` 取配置，dump 里也没有密钥。

## 改部署链：切换（`scripts/release/activate.ts`）

- 先删 cron、再删 web → 换 `current` → `pnpm start` → 闸门。post 迁移只在切换成功之后执行，自动换回才总是与库兼容。
- 闸门：实例都 online；每个进程实际跑的 Node（`pm2 jlist` 的 `node_version`，等都上报了再比）等于 `.node-version`；每个端口的 `/api/health` 回 200 且发布 id 相符；再观察 30 秒（金丝雀不跑 cron，它的作业要到第一拍才开始）。期间任何进程 errored 或重启次数增长都立即判失败。
- Node 不符时删掉应用、`pm2 kill` 并等旧守护进程退出，再 `pnpm start`，时限重新计，仍不符即失败。不用 `pm2 update`：它从列表恢复，在生产上恢复出来是空的，旧守护进程还占着端口。
- 过了就 `pm2 save`（开机自启靠这一次保存）、写 `.kun-activated`，然后清理：没上线过或被回滚过的一律删，其余留最新 3 个与在线的那个；切换之前在线的那一个只要没被回滚过就留到下一次部署，没有标记时不占名额。
- 没过就换回上一版并保存，这个发布随后删除；首次切换时是删掉 `current` 回到旧布局，有 HTTP 应答就算起来了。换回也没做成时退出码 3，那个发布标成 `.kun-rolled-back` 留着。
- 部署在闸门或观察期里被打断的发布可能一直在线却没有 `.kun-activated`（`deploy:list` 显示「上线未确认」）。下一次部署或回滚停应用之前由 `confirmLive` 查它每个端口的健康，都对得上才补写。不要改成见到它在线就补：打断的原因可能正是它起不来，补了它就成了默认的回滚目标。

## 改部署链：回滚（`scripts/release/rollback.ts`、`releaseEnv.ts`）

- 成功后把原来在线的标成 `.kun-rolled-back`（只在往回切时标）；目标切过去了却没过闸门时标的是目标，切回原来的也没做成时照样标；停应用就出错、没有切过去的不标。指定被回滚过的发布过了闸门就去掉标记。
- 停应用之前比较目标与在线两份配置（含 `.env.production`，忽略 `KUN_RELEASE_ID` / `KUN_RELEASE_SHA`），只列键名、不打印值；只提醒不拦，读不到也照常回滚。
