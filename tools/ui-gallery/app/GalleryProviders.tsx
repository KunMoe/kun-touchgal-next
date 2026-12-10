'use client'

// 对照页自己的 Provider 栈: 照抄 app/providers.tsx 里与组件外观有关的那几层, 嵌套顺序与属性相同。
// 不直接导入 ~/app/providers: app/ 之外的模块不得值导入 app/** (lint 的 kun/inv-layer-01),
// 而那个文件的位置又被守护测试与 AGENTS.md 钉住, 不为一个工具搬家。
// app/providers.tsx 一改 (换 HeroUI v3 时会改), 这里要在同一个提交里跟着改, 否则对照页量的不是站点上的样子。
// 省掉的两层: 顶部进度条 (只在导航时出现, 对照页不导航) 与 KunRouterProvider
// (components/ui/ 里没有组件读它; 哪天有格子用到 KunUser / KunAvatar 再加回来)
import { HeroUIProvider } from '@heroui/react'
import { ThemeProvider } from 'next-themes'
import { useRouter } from 'next/navigation'
import { I18nProvider } from 'react-aria-components'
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
    <HeroUIProvider locale="zh-CN" navigate={router.push}>
      <I18nProvider locale="zh-CN">
        <ThemeProvider attribute="class">
          <KunNowProvider now={now}>{children}</KunNowProvider>
        </ThemeProvider>
      </I18nProvider>
    </HeroUIProvider>
  )
}
