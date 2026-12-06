import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KunProcessSingletons } from '~/lib/runtime/processSingleton'

type Name = keyof KunProcessSingletons
const keyOf = (name: Name) => Symbol.for(`kun.process.${name}`)
const slots = globalThis as unknown as Record<symbol, unknown>

// 每次都重新求值模块: 模拟 Turbopack 的另一层 (另一份模块缓存, 同一个 globalThis)。
// 台账把名字绑到了各自的类型上; 这里测的是槽的语义, 放什么都行, 所以取一个不带台账类型的视图
const loadLayer = async () => {
  vi.resetModules()
  return (await import('~/lib/runtime/processSingleton'))
    .kunProcessSingleton as <T>(name: Name, create: () => T) => T
}

afterEach(() => {
  delete slots[keyOf('prisma')]
  delete slots[keyOf('oidc')]
})

describe('kunProcessSingleton', () => {
  it('同一个名字只构造一次, 之后的调用拿到同一个对象', async () => {
    const kunProcessSingleton = await loadLayer()
    const create = vi.fn(() => ({}))
    const first = kunProcessSingleton('prisma', create)
    expect(kunProcessSingleton('prisma', create)).toBe(first)
    expect(create).toHaveBeenCalledTimes(1)
  })

  // 这个模块存在的理由: 模块被再求值一次 (另一层) 也不再构造
  it('模块重新求值之后仍是同一个对象', async () => {
    const layerA = await loadLayer()
    const layerB = await loadLayer()
    expect(layerB).not.toBe(layerA)
    const first = layerA('prisma', () => ({ from: 'a' }))
    const create = vi.fn(() => ({ from: 'b' }))
    expect(layerB('prisma', create)).toBe(first)
    expect(create).not.toHaveBeenCalled()
  })

  it('不同的名字各有一个槽', async () => {
    const kunProcessSingleton = await loadLayer()
    const prisma = kunProcessSingleton('prisma', () => ({}))
    const oidc = kunProcessSingleton('oidc', () => ({}))
    expect(oidc).not.toBe(prisma)
    expect(kunProcessSingleton('oidc', () => ({}))).toBe(oidc)
  })

  it('create 抛错时不占槽, 下一次调用重试', async () => {
    const kunProcessSingleton = await loadLayer()
    const boom = new Error('boom')
    expect(() =>
      kunProcessSingleton('oidc', () => {
        throw boom
      })
    ).toThrow(boom)
    expect(Object.hasOwn(slots, keyOf('oidc'))).toBe(false)
    const value = {}
    expect(kunProcessSingleton('oidc', () => value)).toBe(value)
  })

  // 生产构建里同样分层: 不能像旧的 globalForPrisma 那样只在非生产写 global
  it('生产环境照样写入', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    try {
      const layerA = await loadLayer()
      const layerB = await loadLayer()
      const first = layerA('prisma', () => ({}))
      expect(layerB('prisma', () => ({}))).toBe(first)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('构造结果是假值也算占了槽', async () => {
    const kunProcessSingleton = await loadLayer()
    const create = vi.fn(() => undefined)
    kunProcessSingleton('oidc', create)
    kunProcessSingleton('oidc', create)
    expect(create).toHaveBeenCalledTimes(1)
  })
})
