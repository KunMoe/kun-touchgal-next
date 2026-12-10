'use client'

import { ProgressProvider } from '@bprogress/next/app'
import { HeroUIProvider } from '@heroui/react'
import { ThemeProvider } from 'next-themes'
import { useRouter } from 'next/navigation'
import { I18nProvider } from 'react-aria-components'
import { KunRouterProvider } from '~/components/kun/KunRouterProvider'
import { KunNowProvider } from '~/components/kun/KunNowProvider'

export const Providers = ({
  children,
  now
}: {
  children: React.ReactNode
  now: number
}) => {
  const router = useRouter()
  return (
    <ProgressProvider
      shallowRouting
      color="#006FEE"
      height="4px"
      options={{ showSpinner: false }}
    >
      <KunRouterProvider>
        {/* react-aria 家族单实例后弹层读屏文案随 HeroUIProvider 的 locale（默认 en-US），显式固定中文 */}
        <HeroUIProvider locale="zh-CN" navigate={router.push}>
          {/* components/ui 里建在 react-aria-components 上的组件读的是它自己那份 react-aria 的 locale
              (过渡期与 HeroUI v2 带的那份并存, 互不相通), 同样固定中文: 不写的话服务端按 en-US 渲染、
              水合后改跟浏览器语言, 数字格式与读屏文案就不随站点了 */}
          <I18nProvider locale="zh-CN">
            <ThemeProvider attribute="class">
              <KunNowProvider now={now}>{children}</KunNowProvider>
            </ThemeProvider>
          </I18nProvider>
        </HeroUIProvider>
      </KunRouterProvider>
    </ProgressProvider>
  )
}
