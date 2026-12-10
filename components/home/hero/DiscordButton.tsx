'use client'

import { KunLinkButton } from '~/components/ui/LinkButton'
import { Tooltip } from '~/components/ui/Tooltip'
import { Discord } from '~/components/kun/icons/Discord'
import { kunMoyuMoe } from '~/config/moyu-moe'

// Server Component 中 Tooltip 的 children 是 lazy client reference,
// isValidElement 在服务端为 false, Tooltip 会降级成 <p> 包装导致 hydration 不匹配;
// 需要 Tooltip 包裹客户端组件时, 整段必须落在客户端边界内。
// __tests__/server-graph-heroui.test.ts 对服务端图全图执法: 服务端模块不导入这类浮层
export const DiscordButton = () => {
  return (
    <Tooltip showArrow content="Discord 服务器">
      <KunLinkButton
        isIconOnly
        href={kunMoyuMoe.domain.discord_group}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="加入 Discord 服务器"
        variant="flat"
        color="secondary"
      >
        <Discord />
      </KunLinkButton>
    </Tooltip>
  )
}
