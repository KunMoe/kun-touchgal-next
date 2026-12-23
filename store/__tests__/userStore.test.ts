import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCookieJar } from './cookieJar'

const NAME = 'kun-touchgal-setting-store'
const JAR = {
  [`${NAME}|state|data|kunNsfwEnable`]: 'all',
  [`${NAME}|state|data|kunBlockedTagIds`]: '[10001%2C10002]',
  [`${NAME}|version`]: '0'
}

const USER = {
  uid: 7,
  name: 'kun',
  avatar: '',
  bio: '',
  moemoepoint: 0,
  role: 1,
  dailyCheckIn: 1,
  dailyUploadMb: { used: 0, limit: 5120 },
  enableEmailNotice: false,
  allowPrivateMessage: true,
  blockedTagIds: [1, 2, 3]
}
const UNREAD = {
  hasUnreadNotification: false,
  hasUnreadConversation: false,
  asOf: 1
}

// 版本 1 的存储里的用户: 还带着外链跳转设置的三项 (站点配置, 那时随会话下发)
const V1_USER = {
  ...USER,
  enableRedirect: true,
  excludedDomains: ['example.com'],
  delaySeconds: 5
}

// 版本 0 的存储里的用户: 没有 dailyUploadMb, dailyUploadLimit 装的是当日已用的 MB
const V0_USER = (() => {
  const { dailyUploadMb, ...rest } = V1_USER
  return { ...rest, dailyImageLimit: 3, dailyUploadLimit: 12.5 }
})()

const REDIRECT_KEYS = ['enableRedirect', 'excludedDomains', 'delaySeconds']

let items: Map<string, string>

beforeEach(() => {
  vi.resetModules()
  items = new Map<string, string>()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key)
    }
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

// 顶栏在登录用户每次整页加载时都会把服务端会话写进 userStore。它曾顺带把屏蔽列表同步进
// 设置 store, 于是每次加载都删掉并重写全部设置 cookie
describe('userStore 不碰设置 cookie', () => {
  it('水合设置之后整页加载的会话写入: 一次 cookie 都不写', async () => {
    const jar = createCookieJar(JAR)
    const { useSettingStore } = await import('~/store/settingStore')
    const { reconcileKunSession } = await import('~/store/session')
    const { kunUserStore } = await import('~/store/userStore')
    await useSettingStore.persist.rehydrate()

    reconcileKunSession({ user: USER, unread: UNREAD })
    expect(kunUserStore.getState().user).toEqual(USER)
    expect(jar.writes).toBe(0)
    expect(jar.snapshot()).toEqual(JAR)
  })

  it('屏蔽列表变了也只留在 userStore 里', async () => {
    const jar = createCookieJar(JAR)
    const { useSettingStore } = await import('~/store/settingStore')
    const { patchKunUser, reconcileKunSession } =
      await import('~/store/session')
    const { kunUserStore } = await import('~/store/userStore')
    await useSettingStore.persist.rehydrate()

    reconcileKunSession({ user: USER, unread: UNREAD })
    patchKunUser({ blockedTagIds: [9] })

    expect(kunUserStore.getState().user.blockedTagIds).toEqual([9])
    expect(jar.writes).toBe(0)
    expect(useSettingStore.getState().data.kunNsfwEnable).toBe('all')
  })
})

describe('userStore 的持久化', () => {
  it('存储形状是 { state: { user }, version: 2 }, 不带 status', async () => {
    createCookieJar()
    const { reconcileKunSession } = await import('~/store/session')

    reconcileKunSession({ user: USER, unread: UNREAD })

    expect(JSON.parse(items.get('kun-touchgal-user-store')!)).toEqual({
      state: { user: USER },
      version: 2
    })
  })

  // /doc 这类静态页没有首屏会话, 顶栏先从 localStorage 读回上次的用户再回查
  it('从存储读回来的用户不算判定过的身份', async () => {
    createCookieJar()
    items.set(
      'kun-touchgal-user-store',
      JSON.stringify({ state: { user: USER }, version: 2 })
    )
    const { kunUserStore } = await import('~/store/userStore')
    const { loadKunStoredUid } = await import('~/store/session')

    expect(await loadKunStoredUid()).toBe(USER.uid)

    expect(kunUserStore.getState()).toEqual({ status: 'pending', user: USER })
  })

  // 默认的浅合并会让存储里的任何键盖掉内存; 旧版本或改坏的 partialize 留下的 status
  // 会让没回查过的旧用户直接算作已登录
  it('读回时只取 user, 存储里多出来的 status 不生效', async () => {
    createCookieJar()
    items.set(
      'kun-touchgal-user-store',
      JSON.stringify({
        state: { user: USER, status: 'authenticated' },
        version: 2
      })
    )
    const { kunUserStore } = await import('~/store/userStore')
    const { loadKunStoredUid } = await import('~/store/session')

    await loadKunStoredUid()

    expect(kunUserStore.getState()).toEqual({ status: 'pending', user: USER })
  })
})

describe('userStore 读回存储里的用户', () => {
  it('readKunStoredUser: 旧的两个键去掉, 已用量换进值对象, 上限取常量', async () => {
    const { readKunStoredUser } = await import('~/store/userStore')
    const { RESOURCE_DAILY_UPLOAD_LIMIT_MB } =
      await import('~/constants/resource')

    const user = readKunStoredUser({ user: V0_USER })

    expect(user).toEqual({
      ...USER,
      dailyUploadMb: { used: 12.5, limit: RESOURCE_DAILY_UPLOAD_LIMIT_MB }
    })
    expect(user).not.toHaveProperty('dailyImageLimit')
    expect(user).not.toHaveProperty('dailyUploadLimit')
  })

  // 那三项是站点配置: 留在 user 里的话, 存储里就一直带着一份没人读、也不再更新的旧设置
  it('readKunStoredUser: 版本 1 的用户带的外链跳转三项去掉, 其余原样', async () => {
    const { readKunStoredUser } = await import('~/store/userStore')

    const user = readKunStoredUser({ user: V1_USER })

    expect(user).toEqual(USER)
    for (const key of REDIRECT_KEYS) {
      expect(user).not.toHaveProperty(key)
    }
  })

  it('readKunStoredUser: 旧的已用量不是数字时按 0', async () => {
    const { readKunStoredUser } = await import('~/store/userStore')

    expect(
      readKunStoredUser({ user: { ...V0_USER, dailyUploadLimit: 'x' } })
        ?.dailyUploadMb
    ).toEqual({ used: 0, limit: 5120 })
  })

  it('readKunStoredUser: 已经是新形状的用户原样留着', async () => {
    const { readKunStoredUser } = await import('~/store/userStore')
    const user = { ...USER, dailyUploadMb: { used: 7, limit: 100 } }

    expect(readKunStoredUser({ user })).toEqual(user)
  })

  // 值对象缺一半就不算新形状: 原样留着的话, 弹窗拿 undefined 去算剩余量
  it.each([
    ['只有 used', { used: 7 }],
    ['只有 limit', { limit: 100 }],
    ['null', null],
    ['裸数字', 7]
  ])(
    'readKunStoredUser: dailyUploadMb 不完整 (%s) 时重新拼出来',
    async (_label, dailyUploadMb) => {
      const { readKunStoredUser } = await import('~/store/userStore')

      expect(
        readKunStoredUser({ user: { ...USER, dailyUploadMb } })?.dailyUploadMb
      ).toEqual({ used: 0, limit: 5120 })
    }
  )

  it.each([[null], [undefined], [{}], [{ user: null }], ['x']])(
    'readKunStoredUser: 没有 user 时回 undefined (%j)',
    async (persisted) => {
      const { readKunStoredUser } = await import('~/store/userStore')

      expect(readKunStoredUser(persisted)).toBeUndefined()
    }
  )

  // 回查不可达时顶栏沿用这份用户 (keepKunStoredSession): 缺 dailyUploadMb 的话发布资源弹窗会崩
  it('读到版本 0 的存储: 换成新形状读回, 并按版本 2 写回', async () => {
    createCookieJar()
    items.set(
      'kun-touchgal-user-store',
      JSON.stringify({ state: { user: V0_USER }, version: 0 })
    )
    const { kunUserStore } = await import('~/store/userStore')
    const { loadKunStoredUid } = await import('~/store/session')

    expect(await loadKunStoredUid()).toBe(USER.uid)

    const user = { ...USER, dailyUploadMb: { used: 12.5, limit: 5120 } }
    expect(kunUserStore.getState()).toEqual({ status: 'pending', user })
    expect(kunUserStore.getState().user).not.toHaveProperty('dailyUploadLimit')
    expect(kunUserStore.getState().user).not.toHaveProperty('dailyImageLimit')
    expect(JSON.parse(items.get('kun-touchgal-user-store')!)).toEqual({
      state: { user },
      version: 2
    })
  })

  // 上一版 (版本 1) 留下的存储: 不接的话整份被弃用, 回查不可达时本该沿用的登录用户就成了访客
  it('读到版本 1 的存储: 去掉外链跳转三项读回, 并按版本 2 写回', async () => {
    createCookieJar()
    items.set(
      'kun-touchgal-user-store',
      JSON.stringify({ state: { user: V1_USER }, version: 1 })
    )
    const { kunUserStore } = await import('~/store/userStore')
    const { loadKunStoredUid } = await import('~/store/session')

    expect(await loadKunStoredUid()).toBe(USER.uid)

    expect(kunUserStore.getState()).toEqual({ status: 'pending', user: USER })
    expect(JSON.parse(items.get('kun-touchgal-user-store')!)).toEqual({
      state: { user: USER },
      version: 2
    })
  })

  // 回滚之后还开着的新页面里登录: 旧服务端回的是旧形状, 被按版本 2 写进存储。版本号对不上
  // 才跑的 migrate 管不到它, 所以规整放在每次读回都跑的 merge 里
  it('版本号是 2、形状却是旧的存储: 读回时照样规整', async () => {
    createCookieJar()
    items.set(
      'kun-touchgal-user-store',
      JSON.stringify({ state: { user: V0_USER }, version: 2 })
    )
    const { kunUserStore } = await import('~/store/userStore')
    const { loadKunStoredUid } = await import('~/store/session')

    expect(await loadKunStoredUid()).toBe(USER.uid)

    expect(kunUserStore.getState().user).toEqual({
      ...USER,
      dailyUploadMb: { used: 12.5, limit: 5120 }
    })
  })

  // 更新的构建写下的存储 (将来再换一次形状, 之后回滚到这一版): 不拿这一版的规则去读它、改写它。
  // 按旧版本的规则接下来的话, 不认识的键被留下、dailyUploadMb 被补成 0, 再以版本 2 写回
  it('不认识的版本: 不读、也不在读回时改写存储, 当作没存过', async () => {
    createCookieJar()
    const newer = JSON.stringify({
      state: { user: { ...USER, uid: 9, dailyUpload: { usedMb: 4000 } } },
      version: 3
    })
    items.set('kun-touchgal-user-store', newer)
    const { kunUserStore, KUN_GUEST_USER } = await import('~/store/userStore')
    const { loadKunStoredUid } = await import('~/store/session')

    expect(await loadKunStoredUid()).toBe(0)

    expect(kunUserStore.getState()).toEqual({
      status: 'pending',
      user: KUN_GUEST_USER
    })
    expect(items.get('kun-touchgal-user-store')).toBe(newer)
  })
})
