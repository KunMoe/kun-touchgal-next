'use client'

// 对照页自己的 Provider 栈: 照抄 app/providers.tsx, 嵌套顺序与属性相同。
// 不直接导入 ~/app/providers: app/ 之外的模块不得值导入 app/** (lint 的 kun/inv-layer-01),
// 而那个文件的位置又被守护测试与 AGENTS.md 钉住, 不为一个工具搬家。
// app/providers.tsx 一改 (换 HeroUI v3 时会改), 这里要在同一个提交里跟着改, 否则对照页量的不是站点上的样子。
// KunRouterProvider 不能省: components/ui/Dropdown 打开的菜单从它取 router (菜单项的 href 走站内跳转),
// 没有它菜单一打开就抛错; 它读的进度条路由又要 ProgressProvider (进度条只在导航时出现, 对照页不导航)
import { ProgressProvider } from '@bprogress/next/app'
import { HeroUIProvider } from '@heroui/react'
import { ThemeProvider } from 'next-themes'
import { useRouter } from 'next/navigation'
import { I18nProvider } from 'react-aria-components'
import { KunRouterProvider } from '~/components/kun/KunRouterProvider'
import { KunNowProvider } from '~/components/kun/KunNowProvider'
import type { ReactNode } from 'react'

export const GalleryProviders = ({
  children,
  now
}: {
  children: ReactNode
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
        <HeroUIProvider locale="zh-CN" navigate={router.push}>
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
