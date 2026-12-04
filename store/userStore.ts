import { createStore, useStore } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { toKunDailyUploadQuota } from '~/utils/dailyQuota'
import type { UserState } from '~/types/api/session'

// 这个文档里有没有判定过访客身份。pending 是首帧与等待会话回查的状态, 判定之后只在
// guest 与 authenticated 之间切换, 不再回到 pending
export type KunSessionStatus = 'pending' | 'guest' | 'authenticated'

export interface UserStoreState {
  status: KunSessionStatus
  user: UserState
}

export const KUN_GUEST_USER: UserState = {
  uid: 0,
  name: '',
  avatar: '',
  bio: '',
  moemoepoint: 0,
  role: 1,
  dailyCheckIn: 1,
  dailyUploadMb: toKunDailyUploadQuota(0),
  enableEmailNotice: false,
  allowPrivateMessage: true,
  blockedTagIds: [],

  enableRedirect: true,
  excludedDomains: [],
  delaySeconds: 5
}

// 存储里的 user 从版本 0 换到版本 1: 版本 0 带 dailyImageLimit (没有人读) 与 dailyUploadLimit
// (名字叫上限, 装的是当日已用的 MB), 版本 1 把后者换成 dailyUploadMb 这个值对象。已经是新形状的
// 原样留着; 没有 user 时回 {}, 由下面的 merge 沿用内存里的值
export const migrateKunStoredUser = (
  persisted: unknown
): { user?: UserState } => {
  const user = (persisted as { user?: unknown } | null | undefined)?.user
  if (!user || typeof user !== 'object') {
    return {}
  }
  const { dailyImageLimit, dailyUploadLimit, ...rest } =
    user as Partial<UserState> & {
      dailyImageLimit?: unknown
      dailyUploadLimit?: unknown
    }
  const quota = rest.dailyUploadMb
  return {
    user: {
      ...rest,
      dailyUploadMb:
        typeof quota?.used === 'number' && typeof quota.limit === 'number'
          ? quota
          : toKunDailyUploadQuota(
              typeof dailyUploadLimit === 'number' ? dailyUploadLimit : 0
            )
    } as UserState
  }
}

// 只许 store/session.ts 导入 (kun/inv-session-01): 写入一律经那里的命令, 组件拿不到 setState
export const kunUserStore = createStore<UserStoreState>()(
  persist((): UserStoreState => ({ status: 'pending', user: KUN_GUEST_USER }), {
    name: 'kun-patch-user-store',
    storage: createJSONStorage(() => window.localStorage),
    skipHydration: true,
    // 存储形状是 { state: { user }, version: 1 }。版本与 migrate 成对: 版本对不上又没有 migrate
    // 时 zustand 直接弃用存储里的状态 (记一条 console.error), 所以还没升级的构建读到版本 1 只是
    // 当作没存过, 不会拿着不认识的形状往下走; 这一版读到版本 0 则换成新形状, 不然 dailyUploadMb
    // 缺失, 回查不可达时沿用存储用户 (keepKunStoredSession) 的发布资源弹窗会崩在它上面
    version: 1,
    migrate: (persisted) => migrateKunStoredUser(persisted),
    // status 不持久化: 从 localStorage 读回来的旧用户不算这个文档判定过的身份。读回时也只取
    // user: 默认的浅合并会让存储里的任何键 (旧版本或改坏的 partialize 留下的 status) 盖掉内存
    partialize: (state) => ({ user: state.user }),
    merge: (persisted, current) => ({
      ...current,
      user:
        (persisted as Partial<UserStoreState> | undefined)?.user ?? current.user
    })
  })
)

export const useUserStore = <T>(selector: (state: UserStoreState) => T): T =>
  useStore(kunUserStore, selector)

// 事件处理器里读当前值用 (不订阅)
export const getKunUserSnapshot = () => kunUserStore.getState().user
