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
  blockedTagIds: []
}

// 存储里的 user 读回时规整成这一版的形状; 已经是这一版形状的原样留着, 没有 user 时回 undefined。
// - 版本 0 的 user 带 dailyImageLimit (没有人读) 与 dailyUploadLimit (名字叫上限, 装的是当日已用的
//   MB), 后者换成 dailyUploadMb 这个值对象
// - 版本 0 与 1 的 user 带外链跳转的三项 (enableRedirect / excludedDomains / delaySeconds): 那是站点
//   配置, 不是访客的数据, 已经不经会话下发 (store/siteConfigStore.ts 与 /redirect 的服务端渲染),
//   读回时去掉
// 每次读回都过一遍 (下面的 merge), 不只在版本号变的时候: 版本号对、形状却是旧的存储也读得到 ——
// 回滚之后还开着的新页面里登录, 旧服务端回的是旧形状, 会被按这一版的版本号写进去
export const readKunStoredUser = (
  persisted: unknown
): UserState | undefined => {
  const user = (persisted as { user?: unknown } | null | undefined)?.user
  if (!user || typeof user !== 'object') {
    return undefined
  }
  const {
    dailyImageLimit,
    dailyUploadLimit,
    enableRedirect,
    excludedDomains,
    delaySeconds,
    ...rest
  } = user as Partial<UserState> & {
    dailyImageLimit?: unknown
    dailyUploadLimit?: unknown
    enableRedirect?: unknown
    excludedDomains?: unknown
    delaySeconds?: unknown
  }
  const quota = rest.dailyUploadMb
  return {
    ...rest,
    dailyUploadMb:
      typeof quota?.used === 'number' && typeof quota.limit === 'number'
        ? quota
        : toKunDailyUploadQuota(
            typeof dailyUploadLimit === 'number' ? dailyUploadLimit : 0
          )
  } as UserState
}

// 只许 store/session.ts 导入 (kun/inv-session-01): 写入一律经那里的命令, 组件拿不到 setState
export const kunUserStore = createStore<UserStoreState>()(
  persist((): UserStoreState => ({ status: 'pending', user: KUN_GUEST_USER }), {
    name: 'kun-touchgal-user-store',
    storage: createJSONStorage(() => window.localStorage),
    skipHydration: true,
    // 存储形状是 { state: { user }, version: 2 }。版本对不上时 zustand 才调 migrate, 没有 migrate
    // 就直接弃用存储里的状态 (记一条 console.error): 还没升级的构建读到版本 2 只是当作没存过,
    // 不会拿着不认识的形状往下走。这里只接版本 0 与 1, 原样交给 merge 去规整 (不接的话存储被弃用,
    // 回查不可达时本该沿用的登录用户就成了访客); 别的版本是更新的构建写下的, 抛出去就等于没有
    // migrate —— 不读它, 不拿这一版的规则去改写它
    version: 2,
    migrate: (persisted, version) => {
      if (version !== 0 && version !== 1) {
        throw new Error(`kun-touchgal-user-store: unknown version ${version}`)
      }
      return persisted as Pick<UserStoreState, 'user'>
    },
    // status 不持久化: 从 localStorage 读回来的旧用户不算这个文档判定过的身份。读回时也只取
    // user: 默认的浅合并会让存储里的任何键 (旧版本或改坏的 partialize 留下的 status) 盖掉内存
    partialize: (state) => ({ user: state.user }),
    merge: (persisted, current) => ({
      ...current,
      user: readKunStoredUser(persisted) ?? current.user
    })
  })
)

export const useUserStore = <T>(selector: (state: UserStoreState) => T): T =>
  useStore(kunUserStore, selector)
