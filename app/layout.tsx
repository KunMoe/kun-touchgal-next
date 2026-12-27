import { Suspense } from 'react'
import { Providers } from './providers'
import { KunTopBar } from '~/components/kun/top-bar/TopBar'
import { KunTopBarSession } from '~/components/kun/top-bar/TopBarSession'
import { KunFooter } from '~/components/kun/Footer'
import { KunNavigationBreadcrumb } from '~/components/kun/NavigationBreadcrumb'
import { generateKunMetadata, kunViewport } from './metadata'
import { KunBackToTop } from '~/components/kun/BackToTop'
import { KunSkipLink } from '~/components/kun/SkipLink'
import { KunToaster } from '~/components/kun/toast/KunToaster'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { preconnect, prefetchDNS } from 'react-dom'
import { getServerUserSession } from '~/app/api/user/session/service'
import type { Metadata, Viewport } from 'next'
import '~/styles/index.css'

export const viewport: Viewport = kunViewport
export const metadata: Metadata = generateKunMetadata()

export default function RootLayout({
  children
}: {
  children: React.ReactNode
}) {
  preconnect(kunMoyuMoe.domain.imageBed)
  prefetchDNS(kunMoyuMoe.domain.imageBed)
  const initialSession = getServerUserSession()
  // 请求时刻经 Providers 下发, SSR 与水合首帧据此计算相对时间 (KunTimeAgo); 服务端组件每请求只渲染一次
  // eslint-disable-next-line react-hooks/purity
  const requestTime = Date.now()
  return (
    // next-themes 会在客户端接管 <html> 的 class；只在根节点允许该不可避免差异。
    <html lang="zh-Hans" suppressHydrationWarning>
      {process.env.KUN_VISUAL_NOVEL_TEST_SITE_LABEL && (
        <head>
          <meta name="robots" content="noindex,nofollow" />
          <meta name="googlebot" content="noindex,nofollow" />
        </head>
      )}

      <body>
        <Providers now={requestTime}>
          <div className="relative flex flex-col items-center justify-center min-h-dvh bg-radial">
            <KunSkipLink />
            <Suspense
              fallback={
                <KunTopBar initialSession={null} isSessionPending={true} />
              }
            >
              <KunTopBarSession initialSession={initialSession} />
            </Suspense>
            <KunNavigationBreadcrumb />
            {/* 流式外置的 Suspense 边界由内联 $RC 延迟揭示; 揭示前隐藏页脚, 长内容揭示时就不会把可见的页脚推下去 */}
            {/* 全站唯一的 main, 页面与嵌套布局里不再写。不在这里挂 tabIndex: 「跳到正文」按下时才临时加 */}
            <main
              id="kun-main"
              className="flex min-h-[calc(100dvh-256px)] w-full max-w-7xl grow px-3 outline-none sm:px-6 [&:has(template[id^=B])~footer]:invisible"
            >
              {children}
              <KunToaster />
            </main>
            <KunBackToTop />
            <KunFooter />
          </div>
        </Providers>
      </body>
    </html>
  )
}
