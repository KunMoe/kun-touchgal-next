import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

// 视频播放器的音量偏好: 调过一次, 之后的每个播放器、每个页面都照它起播。Video.js 自己不存
// (Plyr 当年是存的), 由 KunVideoPlayer 在媒体接上之后恢复、变了就写回来
export interface KunVideoPreference {
  volume: number
  muted: boolean
}

const DEFAULT_PREFERENCE: KunVideoPreference = { volume: 1, muted: false }

// 存储里的值不一定是这一版写的: 音量只认 0–1 之间的有限数, 静音只认布尔, 对不上就整条不要
export const toKunVideoPreference = (
  value: unknown
): KunVideoPreference | null => {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const { volume, muted } = value as Partial<
    Record<keyof KunVideoPreference, unknown>
  >
  return typeof volume === 'number' &&
    Number.isFinite(volume) &&
    volume >= 0 &&
    volume <= 1 &&
    typeof muted === 'boolean'
    ? { volume, muted }
    : null
}

// Plyr 把同样两项存在 localStorage 的 plyr 键下 ({ volume, muted, speed, ... })。换播放器之前调过音量的
// 访客, 在这个 store 第一次写入之前仍按那份起播, 不至于第一段视频突然回到满音量。只读不删
const LEGACY_PLYR_KEY = 'plyr'

const readLegacyPlyrPreference = () => {
  try {
    const raw = window.localStorage.getItem(LEGACY_PLYR_KEY)
    return raw ? toKunVideoPreference(JSON.parse(raw)) : null
  } catch {
    // 服务端没有 window; 浏览器禁用站点数据时 localStorage 的 getter 抛错; 内容不是 JSON
    return null
  }
}

interface VideoPlayerStoreState {
  preference: KunVideoPreference
  setPreference: (preference: KunVideoPreference) => void
}

export const useVideoPlayerStore = create<VideoPlayerStoreState>()(
  persist(
    (set, get) => ({
      preference: readLegacyPlyrPreference() ?? DEFAULT_PREFERENCE,
      // 没变就不 set: persist 每次 set 都写一遍存储, 而恢复偏好本身也会触发一次保存
      setPreference: (preference) => {
        const current = get().preference
        if (
          current.volume !== preference.volume ||
          current.muted !== preference.muted
        ) {
          set({ preference })
        }
      }
    }),
    {
      name: 'kun-touchgal-video-player-store',
      storage: createJSONStorage(() => window.localStorage),
      partialize: (state) => ({ preference: state.preference }),
      // 不写 skipHydration: 这份状态不进渲染输出, 没有水合不一致的问题; localStorage 是同步的,
      // store 建好时已经读回, 播放器挂载时 getState() 拿到的就是存下的值
      merge: (persisted, current) => ({
        ...current,
        preference:
          toKunVideoPreference(
            (persisted as Partial<VideoPlayerStoreState> | undefined)
              ?.preference
          ) ?? current.preference
      })
    }
  )
)
