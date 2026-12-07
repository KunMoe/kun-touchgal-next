import { kunMetadata } from './metadata'
import { kunGetActions } from './actions'
import { KunRedirectContainer } from '~/components/redirect/Container'
import type { Metadata } from 'next'

// 倒计时的秒数读自 Redis / admin_setting, 这条数据链不含任何动态 API: 显式声明动态, 构建期的探测
// 渲染才不会去读库, 也不会把构建那一刻的值烤进静态页 (运行时本就因根布局读会话而动态)
export const dynamic = 'force-dynamic'

export const metadata: Metadata = kunMetadata

export default async function Kun() {
  const delaySeconds = await kunGetActions()

  return <KunRedirectContainer delaySeconds={delaySeconds} />
}
