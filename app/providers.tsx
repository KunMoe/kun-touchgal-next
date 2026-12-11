'use client'

import { ProgressProvider } from '@bprogress/next/app'
import { ThemeProvider } from 'next-themes'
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
  return (
    <ProgressProvider
      shallowRouting
      color="#006FEE"
      height="4px"
      options={{ showSpinner: false }}
    >
      <KunRouterProvider>
        {/* components/ui 里建在 react-aria 上的组件 (弹层的读屏文案、进度条与滑块的数字格式等) 读这份
            locale。不写的话服务端按 en-US 渲染、水合后改跟浏览器语言, 数字格式与读屏文案就不随站点了。
            这里不放全局的 react-aria RouterProvider: 带 href 的菜单项由 components/ui/Dropdown.tsx
            在打开的菜单外面自己包一层, 全局的会让 components/ui/Tabs.tsx 的链接标签也改走 router.push */}
        <I18nProvider locale="zh-CN">
          <ThemeProvider attribute="class">
            <KunNowProvider now={now}>{children}</KunNowProvider>
          </ThemeProvider>
        </I18nProvider>
      </KunRouterProvider>
    </ProgressProvider>
  )
}
