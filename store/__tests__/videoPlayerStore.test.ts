import { afterEach, describe, expect, it, vi } from 'vitest'

const NAME = 'kun-touchgal-video-player-store'

// 每个用例一份新的模块实例 (相当于一次新的文档加载) 与一份自己的 localStorage
const loadStore = async (initial: Record<string, string> = {}) => {
  const entries = { ...initial }
  let writes = 0
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => entries[key] ?? null,
      setItem: (key: string, value: string) => {
        writes += 1
        entries[key] = value
      },
      removeItem: (key: string) => {
        delete entries[key]
      }
    }
  })
  const { useVideoPlayerStore } = await import('~/store/videoPlayerStore')
  return {
    store: useVideoPlayerStore,
    entries,
    writes: () => writes
  }
}

const persisted = (preference: unknown) =>
  JSON.stringify({ state: { preference }, version: 0 })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('toKunVideoPreference', () => {
  it('只认 0–1 的有限音量与布尔的静音, 别的整条不要', async () => {
    const { toKunVideoPreference } = await import('~/store/videoPlayerStore')

    expect(toKunVideoPreference({ volume: 0.3, muted: true })).toEqual({
      volume: 0.3,
      muted: true
    })
    expect(toKunVideoPreference({ volume: 0, muted: false })).toEqual({
      volume: 0,
      muted: false
    })
    // Plyr 存的那一份还带着别的键, 只取这两项
    expect(
      toKunVideoPreference({ volume: 1, muted: false, speed: 1.5 })
    ).toEqual({ volume: 1, muted: false })

    for (const value of [
      null,
      undefined,
      'x',
      [],
      { volume: 0.5 },
      { muted: true },
      { volume: '0.5', muted: false },
      { volume: 1.5, muted: false },
      { volume: -0.1, muted: false },
      { volume: Number.NaN, muted: false },
      { volume: 0.5, muted: 'false' }
    ]) {
      expect(toKunVideoPreference(value)).toBeNull()
    }
  })
})

describe('videoPlayerStore 的持久化', () => {
  it('什么都没存过: 满音量、不静音, 也不往存储里写', async () => {
    const { store, writes } = await loadStore()

    expect(store.getState().preference).toEqual({ volume: 1, muted: false })
    expect(writes()).toBe(0)
  })

  // 不写 skipHydration: 播放器挂载时直接 getState(), 那时就得是存下的值
  it('store 建好时已经读回存下的偏好', async () => {
    const { store } = await loadStore({
      [NAME]: persisted({ volume: 0.4, muted: true })
    })

    expect(store.getState().preference).toEqual({ volume: 0.4, muted: true })
  })

  it('存下的值对不上形状时回到缺省, 不带着坏值起播', async () => {
    const { store } = await loadStore({
      [NAME]: persisted({ volume: 7, muted: 'yes' })
    })

    expect(store.getState().preference).toEqual({ volume: 1, muted: false })
  })

  it('变了才写存储: 恢复偏好时回灌同一份值不产生写入', async () => {
    const { store, entries, writes } = await loadStore({
      [NAME]: persisted({ volume: 0.4, muted: false })
    })

    store.getState().setPreference({ volume: 0.4, muted: false })
    expect(writes()).toBe(0)

    store.getState().setPreference({ volume: 0.4, muted: true })
    expect(writes()).toBe(1)
    expect(JSON.parse(entries[NAME]).state).toEqual({
      preference: { volume: 0.4, muted: true }
    })
  })
})

describe('接着用 Plyr 时代存下的音量', () => {
  const LEGACY = JSON.stringify({ volume: 0.2, muted: false, speed: 1 })

  it('这个 store 还没写过时, 按 plyr 键下的那一份起播, 不动那个键', async () => {
    const { store, entries, writes } = await loadStore({ plyr: LEGACY })

    expect(store.getState().preference).toEqual({ volume: 0.2, muted: false })
    expect(writes()).toBe(0)
    expect(entries.plyr).toBe(LEGACY)
  })

  it('自己存过之后以自己的为准', async () => {
    const { store } = await loadStore({
      plyr: LEGACY,
      [NAME]: persisted({ volume: 0.9, muted: true })
    })

    expect(store.getState().preference).toEqual({ volume: 0.9, muted: true })
  })

  it('plyr 键下不是 JSON、或形状不对时当它不存在', async () => {
    for (const plyr of ['not json', '{"volume":"loud"}', 'null']) {
      const { store } = await loadStore({ plyr })
      expect(store.getState().preference).toEqual({ volume: 1, muted: false })
      vi.resetModules()
    }
  })

  // 浏览器禁用站点数据时 window.localStorage 的 getter 抛错
  it('读不了存储时照缺省值工作', async () => {
    vi.stubGlobal('window', {
      get localStorage(): Storage {
        throw new Error('SecurityError')
      }
    })
    const { useVideoPlayerStore } = await import('~/store/videoPlayerStore')

    expect(useVideoPlayerStore.getState().preference).toEqual({
      volume: 1,
      muted: false
    })
  })
})
