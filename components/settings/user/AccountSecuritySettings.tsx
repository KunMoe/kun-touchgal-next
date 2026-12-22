'use client'

import { useState } from 'react'
import { Email } from './Email'
import { Password } from './Password'
import { LoginSessions } from './LoginSessions'
import { TwoFactorAuth } from './TwoFactorAuth'
import { Reset } from './Reset'

export const AccountSecuritySettings = () => {
  // 「登录会话」的刷新序号, 变一次重读一次。改邮箱、开关两步验证会在服务端登出其它设备
  // (server/auth/securityEvents.ts 里 redis 为 others 的事件), 成功后要推进它
  const [sessionsVersion, setSessionsVersion] = useState(0)
  const refreshSessions = () => setSessionsVersion((version) => version + 1)

  return (
    <>
      <Email onOthersSignedOut={refreshSessions} />
      <Password />
      <LoginSessions version={sessionsVersion} onRefresh={refreshSessions} />
      <TwoFactorAuth onOthersSignedOut={refreshSessions} />
      <Reset />
    </>
  )
}
