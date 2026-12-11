// 本机 Chrome 无头模式的 CDP 薄封装 (仓库没有 playwright 包; Node 自带全局 WebSocket, 不需要依赖)。
// 取自 docs/tmp/t63/smoke/cdp.mjs, 只留对照页截图要用的部分。
// 所有主机名一律解析失败 (--host-resolver-rules), 只有 127.0.0.1 这个字面地址连得上: 没有请求能离开本机。
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export const launch = async ({
  profileDir,
  timeout = 30000,
  extraArgs = []
}) => {
  fs.rmSync(profileDir, { recursive: true, force: true })
  fs.mkdirSync(profileDir, { recursive: true })
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      '--window-size=1280,900',
      '--no-first-run',
      '--no-default-browser-check',
      '--use-mock-keychain',
      '--password-store=basic',
      // 通配规则连 IP 字面量也会映射掉, 所以要把本机地址排除在外
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
      // macOS 的覆盖式滚动条滚动后才出现、过一会儿淡出, 截图会因时机不同而不同
      '--hide-scrollbars',
      // 像素可复现: 固定颜色空间, 不做 GPU 合成差异
      '--force-color-profile=srgb',
      '--disable-gpu',
      '--font-render-hinting=none',
      // 局部重绘只重新光栅化脏矩形, 圆角边缘的抗锯齿会与整块光栅化差 1 个色阶 (同一下拉第一次展开后实测),
      // 截图结果就取决于这一页之前画过什么。关掉之后每次都整块重画
      '--disable-partial-raster',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--disable-default-apps',
      '--disable-extensions',
      '--disable-domain-reliability',
      '--disable-client-side-phishing-detection',
      '--no-pings',
      '--disable-features=OptimizationHints,MediaRouter,Translate',
      ...extraArgs,
      'about:blank'
    ],
    { stdio: 'ignore' }
  )

  // 调用方在 finally 里调 close(), 但进程也可能不经 finally 就退出 (未接住的异常、输出管道被对端关掉
  // 引发的 EPIPE、被 kill): 曾因此留下过父进程为 1 的孤儿 Chrome。所以进程退出时一律同步杀掉这次起的
  // Chrome、删掉它的 profile。'exit' 事件在异常退出时也会触发, 信号的默认处理不会, 所以把信号转成 exit
  const reap = () => {
    chrome.kill('SIGKILL')
    try {
      fs.rmSync(profileDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100
      })
    } catch {
      // 退出途中删不掉就留着, 下次同名启动会先清掉它
    }
  }
  const onSignal = (signal) => process.exit(128 + os.constants.signals[signal])
  const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP']
  process.on('exit', reap)
  for (const signal of SIGNALS) process.on(signal, onSignal)
  const unhook = () => {
    process.off('exit', reap)
    for (const signal of SIGNALS) process.off(signal, onSignal)
  }

  // Chrome 先建出这个文件、再写进内容: 文件已经在、内容还是空的时候读到过 (构建刚结束、机器正忙),
  // 拼出 ws://127.0.0.1:undefined 整轮退出。所以等到端口与路径两行都读得出来
  const portFile = path.join(profileDir, 'DevToolsActivePort')
  const readEndpoint = () => {
    if (!fs.existsSync(portFile)) return null
    const match = /^(\d+)\n(\/devtools\/browser\/[\w-]{36})\s*$/.exec(
      fs.readFileSync(portFile, 'utf8')
    )
    return match && `ws://127.0.0.1:${match[1]}${match[2]}`
  }
  let endpoint = readEndpoint()
  for (let i = 0; i < 150 && !endpoint; i++) {
    await sleep(100)
    endpoint = readEndpoint()
  }
  if (!endpoint) throw new Error(`Chrome 没有写出调试端口: ${portFile}`)
  const ws = new WebSocket(endpoint)
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = () => reject(new Error('连不上 Chrome 的调试端口'))
  })

  let seq = 0
  const pending = new Map()
  const listeners = new Set()
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id) {
      const waiter = pending.get(msg.id)
      pending.delete(msg.id)
      if (!waiter) return
      if (msg.error) {
        waiter.reject(new Error(`${waiter.method}: ${msg.error.message}`))
      } else {
        waiter.resolve(msg.result)
      }
      return
    }
    for (const listener of listeners) listener(msg)
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++seq
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`CDP ${method} 超过 ${timeout}ms 没有应答`))
      }, timeout)
      pending.set(id, {
        method,
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        }
      })
      ws.send(JSON.stringify({ id, method, params, sessionId }))
    })

  const newPage = async () => {
    const { browserContextId } = await send('Target.createBrowserContext')
    const { targetId } = await send('Target.createTarget', {
      url: 'about:blank',
      browserContextId
    })
    const { sessionId } = await send('Target.attachToTarget', {
      targetId,
      flatten: true
    })
    const s = (method, params) => send(method, params, sessionId)
    await s('Page.enable')
    await s('Runtime.enable')

    const errors = []
    listeners.add((msg) => {
      if (msg.sessionId !== sessionId) return
      if (msg.method === 'Runtime.exceptionThrown') {
        const details = msg.params.exceptionDetails
        errors.push(
          `pageerror: ${(details.exception?.description ?? details.text).slice(0, 300)}`
        )
      }
      if (
        msg.method === 'Runtime.consoleAPICalled' &&
        msg.params.type === 'error'
      ) {
        errors.push(
          `console: ${msg.params.args
            .map((arg) => arg.value ?? arg.description ?? '')
            .join(' ')
            .slice(0, 300)}`
        )
      }
    })

    const evaluate = async (fn, arg) => {
      const { result, exceptionDetails } = await s('Runtime.evaluate', {
        expression: `(${fn})(${arg === undefined ? '' : JSON.stringify(arg)})`,
        awaitPromise: true,
        returnByValue: true
      })
      if (exceptionDetails) {
        throw new Error(
          exceptionDetails.exception?.description ?? exceptionDetails.text
        )
      }
      return result.value
    }

    const waitFor = async (fn, arg, wait = timeout) => {
      const deadline = Date.now() + wait
      for (;;) {
        let value = false
        try {
          value = await evaluate(fn, arg)
        } catch {
          // 导航途中执行上下文被销毁, 下一轮重试
        }
        if (value) return value
        if (Date.now() > deadline) {
          throw new Error(
            `等待超时 (${wait}ms): ${String(fn).replace(/\s+/g, ' ').slice(0, 140)}`
          )
        }
        await sleep(50)
      }
    }

    return {
      errors,
      cdp: s,
      evaluate,
      waitFor,
      // Page.navigate 在导航开始时就返回: 先换成空白页, 再等新文档里的标记出现,
      // 不会把旧文档的 readyState 当成新页面已经好了
      goto: async (url, readyExpression) => {
        await s('Page.navigate', { url: 'about:blank' })
        await waitFor(() => location.href === 'about:blank')
        await s('Page.navigate', { url })
        await waitFor(readyExpression, undefined, 60000)
      },
      setViewport: (width, height) =>
        s('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false
        }),
      mouse: (type, x, y) =>
        s('Input.dispatchMouseEvent', {
          type,
          x,
          y,
          button: type === 'mouseMoved' ? 'none' : 'left',
          buttons: type === 'mousePressed' ? 1 : 0,
          clickCount: type === 'mouseMoved' ? 0 : 1
        }),
      tab: async () => {
        const key = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }
        await s('Input.dispatchKeyEvent', { type: 'keyDown', ...key })
        await s('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
      },
      // clip 是文档坐标 (CSS 像素)
      screenshot: async (file, clip) => {
        const { data } = await s('Page.captureScreenshot', {
          format: 'png',
          clip: { ...clip, scale: 1 },
          captureBeyondViewport: false
        })
        fs.writeFileSync(file, Buffer.from(data, 'base64'))
      },
      close: () =>
        send('Target.disposeBrowserContext', { browserContextId }).catch(
          () => undefined
        )
    }
  }

  return {
    newPage,
    close: async () => {
      unhook()
      try {
        ws.close()
      } catch {
        // 已经断开
      }
      chrome.kill('SIGTERM')
      await sleep(500)
      // 只删自己这次用的 profile
      fs.rmSync(profileDir, { recursive: true, force: true })
    }
  }
}
