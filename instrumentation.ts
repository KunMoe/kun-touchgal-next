import type { Instrumentation } from 'next'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // 等已经交给 stderr 的日志写出去再退出: stderr 是不是同步写取决于平台与它接的是什么 (macOS 的管道上
    // 实测紧跟着 process.exit 会截掉大半), 等写出的回调在哪里都对。
    // 回调不一定到 (PM2 的 cluster 模式接管了 stderr.write, 没配日志文件时不调回调), 所以另设时限。
    // 返回的 Promise 永不落定: 调用方 return 它, register() 就不会在退出之前放行请求。
    // 写在这个 if 里面而不是模块顶层: Next 把本文件也按 Edge 运行时编译一份, 那一份的检查器只按语法
    // 位置认 NEXT_RUNTIME 守卫, 守卫之外的 process.exit / process.stderr 每次 dev 启动与构建都报告警
    const exitAfterStderrFlush = (code: number) =>
      new Promise<never>(() => {
        const exit = () => process.exit(code)
        setTimeout(exit, 1000)
        process.stderr.write('', 'utf8', exit)
      })

    const { kunLog } = await import('./lib/log.server')

    // 启动的任何一步失败都记一条日志、自己以退出码 1 退出, 不把错误抛给 Next: 生产服务器不因
    // register() 抛错而退出 (next-server.js 把 prepare 的失败留到每个请求里再抛), 进程会一直活着、
    // 每个请求回 500, PM2 里看是 online, cron 进程则不起作业也不报错
    try {
      // 第一件事: 这个进程自己的环境不合 schema 就不启动。构建期的 dotenv-check 校验的是构建那一刻的
      // 环境; 没随产物复制的 .env.local、发布之后手改的 .env 只有在这里才看得见。部署链的金丝雀先于
      // 切换跑到这一句, 不过的发布上不了线
      const { assertServerEnv } = await import('./config/env.server')
      const features = assertServerEnv()

      // 每进程限制 libvips 每次编码用 1 线程: cluster (16 实例) 下避免 16×核数 过度
      // 订阅, 也让 withEncodeSlot 的并发计数与实际线程占用一致
      const sharp = (await import('sharp')).default
      sharp.concurrency(1)

      // Next 已注册只记录、不退出的同类监听 (process-error-handlers.js), 这里只补一行带上下文的
      // 结构化日志。异常用 uncaughtExceptionMonitor: 只观察, 不改变进程对异常的处置
      process.on('unhandledRejection', (reason) => {
        kunLog('process.unhandled', { kind: 'unhandledRejection' }, reason)
      })
      process.on('uncaughtExceptionMonitor', (error, origin) => {
        kunLog('process.unhandled', { kind: origin }, error)
      })
      kunLog('config.ready', features)

      if (process.env.KUN_ENABLE_CRON === 'true') {
        const { handleKunJobShutdownSignals, startKunJobs } =
          await import('./server/cron')
        handleKunJobShutdownSignals(await startKunJobs())
      }
    } catch (error) {
      // 按名字认 (config/env.server.ts 的 KunEnvError): 那个模块自己加载失败时也走到这里, 拿不到它的类
      const invalidEnv = error instanceof Error && error.name === 'KunEnvError'
      kunLog(invalidEnv ? 'config.invalid' : 'startup.failed', {}, error)
      return exitAfterStderrFlush(1)
    }
  }
}

// Next 在这个钩子之后仍会打印自己那份不带时间与路由的堆栈 (关不掉)。这一行自带堆栈: Route
// Handler 的错误没有 digest, 16 个实例的日志合并后, 只有上下文的一行与那份裸堆栈对不上。
// 只读 x-request-id 一个请求头 (其余含会话 cookie), path 去掉 query (撤销链接把令牌放在 query
// 里); 只做同步写, 不做网络 I/O
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context
) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') {
    return
  }
  const { kunLog } = await import('./lib/log.server')
  const requestId = request.headers['x-request-id']
  const digest =
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof error.digest === 'string'
      ? error.digest
      : undefined
  kunLog(
    'request.unhandled',
    {
      path: request.path.split('?')[0],
      method: request.method,
      routePath: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource,
      revalidateReason: context.revalidateReason,
      digest,
      requestId: Array.isArray(requestId) ? requestId[0] : requestId
    },
    error
  )
}
