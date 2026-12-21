import { useEffect, useRef, useState } from 'react'
import { kunFetchGet } from '~/utils/kunFetch'

const requestModerationStatus = () =>
  kunFetchGet('/user/setting/moderation-status')

let inFlight: ReturnType<typeof requestModerationStatus> | null = null

// 头像与签名两张卡片同时挂载, 各要同一份应答里的一个字段: 在途的请求共用一个。
// 只共用在途的, 不留结果: 再次进入设置页要重新读
export const loadModerationStatus = () => {
  inFlight ??= requestModerationStatus().finally(() => {
    inFlight = null
  })
  return inFlight
}

// 账户设置页读取自身头像 / 签名审核状态, 使「审核中」提示在刷新后持久展示
export const useModerationPending = (field: 'avatarPending' | 'bioPending') => {
  const [pending, setPending] = useState(false)
  // 用户本次提交后忽略仍在途的初始 GET, 避免旧状态覆盖 POST 刚设的 pending
  const submittedRef = useRef(false)

  useEffect(() => {
    let ignore = false
    // 审核状态拉取失败 (以字符串回报) 不影响页面主功能, 不提示
    void loadModerationStatus().then((res) => {
      if (!ignore && !submittedRef.current && res && typeof res !== 'string') {
        setPending(res[field])
      }
    })
    return () => {
      ignore = true
    }
  }, [field])

  // 提交后本地即时反映审核状态, 并标记忽略在途初始 GET
  const markPending = (value: boolean) => {
    submittedRef.current = true
    setPending(value)
  }

  return { pending, markPending }
}
