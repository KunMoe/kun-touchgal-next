import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { PHASE_PRODUCTION_BUILD } from 'next/constants'
import { kunImagesConfig } from '~/config/image-optimizer'
import nextConfig from '~/next.config'
import type { NextConfigComplete } from 'next/dist/server/config-shared'

// next.config.ts 的第一行导入会读 .env 并校验, 缺 .env 就 process.exit: 换成空模块, 这里只看它导出的对象。
// 工厂只在这个模块真的被导入时才执行, 记一笔供下面的用例核对 (这个文件导入的别的模块都不导入它)
const dotenvCheck = vi.hoisted(() => ({ imported: false }))
vi.mock('~/validations/dotenv-check', () => {
  dotenvCheck.imported = true
  return {}
})

// loadConfig 给出构建写进 standalone 的规范化配置。默认导出经 require 取: 这个文件是 CJS, 原生 ESM
// 互操作下的 default 是整个 exports
const require = createRequire(import.meta.url)
const loadConfig = (
  require('next/dist/server/config') as {
    default: (
      phase: string,
      dir: string,
      opts: { customConfig: object; silent: boolean }
    ) => Promise<NextConfigComplete>
  }
).default

const here = fileURLToPath(new URL('.', import.meta.url))

describe('next.config.ts 的接线', () => {
  // 比的是导出的对象本身: 展开后盖掉、导出时另包一层、事后给 images 赋值, 都不再是同一个引用或同一份内容
  it('images 段原样取 kunImagesConfig, 不在旁边另加条目', () => {
    expect(nextConfig.images).toBe(kunImagesConfig)
  })

  // 构建期的环境闸门是这一行导入的副作用。远程图的名单还在的时候它导出的 env 被用着, 删了编译不过;
  // 现在没有哪个绑定拉着它, 删掉或注释掉这一行构建照样通过、只是不再校验 .env。看的是导入有没有真的
  // 发生, 不看源码文本
  it('仍然导入 dotenv-check', () => {
    expect(dotenvCheck.imported).toBe(true)
  })
})

describe('/_next/image', () => {
  // 关着的: unoptimized 为真时 Next 对这个地址回 404 (端到端由发布链的金丝雀核对, 见
  // scripts/release/smoke.ts), next/image 直接输出原图地址。要重新打开或往这个对象里加名单、
  // 远程条目之前, 先读 config/image-optimizer.ts 的文件头: 名单关不住这个端点
  it('图片优化是关着的, images 段只有这一个开关', async () => {
    expect(kunImagesConfig).toEqual({ unoptimized: true })
    // dir 只用来找 .env 与锁文件: 给这个目录, 里面没有 .env, 进程环境不会被改
    const config = await loadConfig(PHASE_PRODUCTION_BUILD, here, {
      customConfig: { images: nextConfig.images },
      silent: true
    })
    expect(config.images.unoptimized).toBe(true)
    expect(config.images.loader).toBe('default')
  })
})
