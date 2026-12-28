import { kunUserStore, KUN_GUEST_USER } from './userStore'
import { kunUnreadStore, KUN_NO_UNREAD } from './messageStore'
import { useSettingStore } from './settingStore'
import { kunFetchGet } from '~/utils/kunFetch'
import type {
  PointBalanceSnapshot,
  UserSession,
  UserState
} from '~/types/api/session'
import type { UnreadSnapshot } from '~/types/api/message'

// 客户端会话镜像 (userStore 的身份与用户、messageStore 的未读) 的唯一写者。组件只读两个
// store, 状态迁移都在这里: 「登出要清哪些 store」「写回不得用点击那一帧的快照」「旧快照
// 不得盖掉新值」各只写一次, 在 node 下有行为测试 (store/__tests__/session.test.ts)

// 改动只收这次改了的字段: 合并发生在 set 里, 基于当前状态, 两个在途请求先后落地互不覆盖。
// uid / role 不由客户端改; 萌萌点只收增量 (增量可交换, 应答乱序也不丢), 服务端读到的绝对值走
// applyPointBalanceSnapshot。三个 never 键让 patchKunUser({ ...user, x }) 这类整份快照的展开
// 编译不过, 其余展开由 kun/inv-session-02 拦
export type UserStatePatch = Partial<
  Omit<UserState, 'uid' | 'role' | 'moemoepoint'>
> & {
  uid?: never
  role?: never
  moemoepoint?: never
  moemoepointDelta?: number
}

// 未读按服务端算出快照的时刻排序, 只让不早于当前值的落地: 首屏快照排在懒块之后才写入、
// router.refresh 带回的旧值, 都盖不掉已读接口刚写入的新值。只比服务端时间戳, 与客户端时钟无关
export const applyUnreadSnapshot = (snapshot: UnreadSnapshot) => {
  if (snapshot.asOf < kunUnreadStore.getState().asOf) {
    return
  }
  kunUnreadStore.setState({
    hasUnreadNotification: snapshot.hasUnreadNotification,
    hasUnreadConversation: snapshot.hasUnreadConversation,
    asOf: snapshot.asOf
  })
}

// 铃铛的乐观清除: 不改时刻, 随后已读接口的快照照常落地
export const markNotificationsSeen = () => {
  kunUnreadStore.setState({ hasUnreadNotification: false })
}

const resetUnread = () => {
  kunUnreadStore.setState(KUN_NO_UNREAD)
}

// 站内登入、登出与换号的代次。要等一阵才落地的结果 (顶栏等设置 store 读回的首屏会话、会话回查、
// 补取的未读) 落地前比一下: 等待期间换过账号或登出过就丢弃, 不把新账号盖回旧账号、
// 不把刚登入的会话按旧的 401 登出、不把上一账号的未读落到新账号上
let kunSessionEpoch = 0
export const getKunSessionEpoch = () => kunSessionEpoch

const hasStoredUser = () => {
  try {
    return Boolean(window.localStorage.getItem('kun-touchgal-user-store'))
  } catch {
    return true
  }
}

// 首屏没有会话时这台设备记着的用户 uid。只在还没判定身份时读存储; 判定过之后 (同一文档里
// router.refresh 带回的会话变成没有) 以内存为准 —— 存储可能已被别的标签页改写成访客或另一个账号
export const loadKunStoredUid = async () => {
  if (kunUserStore.getState().status === 'pending' && hasStoredUser()) {
    // 浏览器禁用站点数据时 window.localStorage 的 getter 抛错, persist 不会被装上
    await kunUserStore.persist?.rehydrate()
  }
  return kunUserStore.getState().user.uid
}

// 服务端给出的会话: 首屏的 initialSession、同一文档里 router.refresh 带回的新快照、缺会话时
// 回查的结果。同一账号以服务端快照覆盖 user (refresh 晚于它发出之前完成的所有写入, 保留
// 刷新自愈); 换了账号先清掉上一账号的未读。pending 时不清: 那时已落地的未读快照来自已读接口,
// 比首屏快照新
export const reconcileKunSession = ({ user, unread }: UserSession) => {
  const current = kunUserStore.getState()
  if (current.status !== 'pending' && current.user.uid !== user.uid) {
    kunSessionEpoch++
    resetUnread()
  }
  kunUserStore.setState({ status: 'authenticated', user })
  applyUnreadSnapshot(unread)
}

// 没有会话, 本地也没记着用户
export const markKunSessionGuest = () => {
  if (kunUserStore.getState().status === 'pending') {
    kunUserStore.setState({ status: 'guest' })
  }
}

// 缺会话时回查不可达: 沿用这台设备上记下的用户, 等下一次整页加载再判定
export const keepKunStoredSession = () => {
  const { status, user } = kunUserStore.getState()
  if (status === 'pending') {
    kunUserStore.setState({ status: user.uid ? 'authenticated' : 'guest' })
  }
}

// 补取未读: 登入之后一次, 之后由顶栏的铃铛在切回页面与换页时按间隔调。失败就留着原来的状态
export const refreshKunUnread = () => {
  const epoch = kunSessionEpoch
  void kunFetchGet('/message/unread').then((res) => {
    if (typeof res !== 'string' && epoch === kunSessionEpoch) {
      applyUnreadSnapshot(res)
    }
  })
}

// 登录、2FA 第二步与注册共用。这三个接口不带未读, 登入后补取一次
export const signInKunSession = (user: UserState) => {
  kunSessionEpoch++
  resetUnread()
  kunUserStore.setState({ status: 'authenticated', user })
  refreshKunUnread()
}

// 所有登出路径的客户端清理 (导航与提示在 hooks/useKunSession.ts)。分级偏好随会话重置
export const endKunClientSession = () => {
  kunSessionEpoch++
  kunUserStore.setState({ status: 'guest', user: KUN_GUEST_USER })
  resetUnread()
  useSettingStore.getState().resetData()
}

// 只在已登录时生效: pending 窗口里的改动会被随后的首屏快照覆盖, 登出后的晚到应答不该写回
export const patchKunUser = ({
  moemoepointDelta = 0,
  ...fields
}: UserStatePatch) => {
  if (kunUserStore.getState().status !== 'authenticated') {
    return
  }
  kunUserStore.setState((state) => ({
    user: {
      ...state.user,
      ...fields,
      moemoepoint: state.user.moemoepoint + moemoepointDelta
    }
  }))
}

// 页面随数据下传的余额 (商店页): 以它为准, 之后的增量接着往上加。
// 只收比上次落地的更新的: 浏览器后退会拿之前那份页面数据重新挂载, 其中的余额早于这期间的消费与
// 奖励, 落地就把它们抹掉了。uid 不符是换号之前取的数据, 判定之前与登出之后同样不落地
let kunPointBalanceAsOf = 0
export const applyPointBalanceSnapshot = ({
  uid,
  moemoepoint,
  asOf
}: PointBalanceSnapshot) => {
  const { status, user } = kunUserStore.getState()
  if (
    status !== 'authenticated' ||
    user.uid !== uid ||
    asOf <= kunPointBalanceAsOf
  ) {
    return
  }
  kunPointBalanceAsOf = asOf
  kunUserStore.setState((state) => ({ user: { ...state.user, moemoepoint } }))
}
