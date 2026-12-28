---
paths:
  - 'lib/log.server.ts'
  - 'lib/__tests__/log*.test.ts'
  - 'instrumentation.ts'
  - 'app/error.tsx'
  - 'app/global-error.tsx'
  - 'server/cache/stats.ts'
  - 'scripts/cache/**'
  - 'ecosystem.config.cjs'
---

# 服务端日志

唯一的出口是 `lib/log.server.ts` 的 `kunLog(事件, 字段, err)`，每条一行 JSON；warn / error 写 stderr，info 写 stdout。信封的形状、`err` 留下哪些部分、节流怎样算，都在它的文件头。

## 记一条日志

- 事件先在 `KUN_LOG_EVENTS` 登记，级别、节流与允许写出的字段由登记表决定，调用点只选事件。没登记的字段在运行时丢弃，字符串截到 256 个字符。
- 请求头、cookie、整行 user、中继的原始响应体、邮箱、令牌都不要写进字段：类型拦不住字符串里装了什么，登记字段时就把关。
- `err.message` 不过滤，库的报错会把出错的值写进去；截断只降低、不消除这类泄漏。
- `throttleBy` 只指向低基数字段（命名空间、状态），不指向 id。
- best-effort 的调用写 `.catch((error) => kunLog(...))`（`kunLog` 永不抛出），不要写 `.catch(() => undefined)` 把有后果的失败吞掉。
- 不要再写 `logXxxError` 一类的包装；存量几处留给缓存原语收口时删。

## 没接住的错误

- 页面、Route Handler、Server Action、proxy 里没接住的错误由 `instrumentation.ts` 的 `onRequestError` 记 `request.unhandled`。`kunRoute` 对未知异常原样重抛，不自己记。
- 它的 path 去掉 query（撤销链接把令牌放在 query 里），请求头只读 `x-request-id`。这个头要由 nginx 用 `proxy_set_header X-Request-Id $request_id` 覆盖，否则是客户端自报的。
- `app/error.tsx` 与 `app/global-error.tsx` 显示的错误编号就是这一行的 `digest`。Route Handler 的错误没有 digest，靠这一行自带的调用栈对照。

## `no-console`

- 是 error，只放行 `scripts/**`、`migration/**`、`validations/dotenv-check.ts` 与测试。不要为了消 lint 删日志。
- 客户端还没有日志出口（上报暂缓）：`useKunCap.ts`、`useResourceUploads.ts`、`kunFetch.ts` 是写明原因的行内 disable。
- `server/cache/stats.ts` 的 `kun.cache.stats` 是 `pnpm cache:stats` 解析的度量契约，不是日志事件，保留行内 disable。

## 测试

- `vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))` 之后断言事件名与字段。
- `vi.restoreAllMocks()` 清不掉工厂里 `vi.fn` 的调用记录，要精确比对调用列表的用例自己 `mockClear()`。

## PM2 的日志文件

- 两个 app 都设 `merge_logs`，16 个 cluster 实例并进同一个 `~/.pm2/logs/<app>-out.log` / `<app>-error.log`。不开 `log_type: 'json'`：`kunLog` 的行本身是 JSON，会双重编码。
- `log_date_format` 只给 cluster 模式的 web。fork 模式的 cron 不要加：pm2 7.0.1 在那里按管道分块切行，突发的日志会丢行（实测与出处在 `ecosystem.config.cjs` 的注释）；cron 的 `kunLog` 行自带 `ts`。
- 读日志时先剥掉时间前缀，再让 jq 跳过不是 JSON 的行。不带 `-R … fromjson?` 时，Next 裸堆栈里的 `{ digest: '…' }` 会让 jq 报错退出，后面的行全丢：

  ```bash
  sed 's/^[^{]*//' ~/.pm2/logs/kun-touchgal-next-error.log | jq -cR 'fromjson? | select(.event == "request.unhandled")'
  ```

- 日志体积由主机上的 pm2-logrotate 兜底：`pm2 install pm2-logrotate`（要能访问 npm registry），`pm2 set pm2-logrotate:max_size 100M`、`pm2-logrotate:retain 14`、`pm2-logrotate:compress true`。
- 日志选项的变更在下一次 `pnpm deploy:build`（先 `pm2 delete` 再起）时生效。
