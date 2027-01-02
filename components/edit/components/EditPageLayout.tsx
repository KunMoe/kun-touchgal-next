'use client'

import { useEffect, useState } from 'react'
import { ListTree } from 'lucide-react'
import { Card, CardBody } from '~/components/ui/Card'
import { cn } from '~/utils/cn'
import type { ReactNode } from 'react'

export interface EditNavSection {
  id: string
  label: string
  icon: ReactNode
  hasError?: boolean
  badge?: string
}

interface Props {
  title: string
  subtitle?: ReactNode
  badge?: ReactNode
  headerActions?: ReactNode
  sections: EditNavSection[]
  sidebarFooter: ReactNode
  children: ReactNode
}

// 裁定: 点目录 (桌面端右侧与移动端横向两处) 直接跳到分区, 不做平滑滚动,
// 所以这里写 'instant' 而不取 kunScrollBehavior(); 不要改回去
const scrollToSection = (id: string) => {
  const element = document.getElementById(id)
  if (!element) {
    return
  }
  element.scrollIntoView({
    behavior: 'instant',
    block: 'start'
  })
}

// 建档 (/edit/create) 与重写 (/edit/rewrite/[uniqueId]) 共用的页面骨架:
// 顶部标题与操作栏 + 移动端横向分区跳转 + 桌面端左侧主表单 / 右侧吸顶目录与状态提交栏
export const EditPageLayout = ({
  title,
  subtitle,
  badge,
  headerActions,
  sections,
  sidebarFooter,
  children
}: Props) => {
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '')
  const sectionIdsKey = sections.map((section) => section.id).join(',')

  // 被动滚动监听定位当前可见分区: 不建 IntersectionObserver (kun/inv-list-01),
  // 对 5 个较长的表单卡片来说按视口顶边 128px 阈值回溯最后一个经过的分区更稳
  useEffect(() => {
    const sectionIds = sectionIdsKey ? sectionIdsKey.split(',') : []
    if (!sectionIds.length) {
      return
    }

    let rafId = 0

    const updateActive = () => {
      rafId = 0
      let current = sectionIds[0]
      for (const id of sectionIds) {
        const element = document.getElementById(id)
        if (element && element.getBoundingClientRect().top <= 128) {
          current = id
        }
      }
      setActiveId((prev) => (prev === current ? prev : current))
    }

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateActive)
      }
    }

    updateActive()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
      }
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [sectionIdsKey])

  return (
    <div className="w-full py-4 sm:py-6 mx-auto">
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <div className="text-sm text-default-500">{subtitle}</div>
          )}
        </div>
        {headerActions && <div className="shrink-0">{headerActions}</div>}
      </header>

      <nav
        aria-label="表单分区跳转"
        className="mb-4 flex items-center gap-2 overflow-x-auto pb-1 lg:hidden"
      >
        {sections.map((section) => {
          const isActive = activeId === section.id
          return (
            <a
              key={section.id}
              href={`#${section.id}`}
              onClick={(event) => {
                event.preventDefault()
                scrollToSection(section.id)
              }}
              aria-current={isActive ? 'location' : undefined}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                isActive
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-default-200 bg-content1 text-default-600 hover:border-default-300 hover:text-foreground'
              )}
            >
              <span aria-hidden="true" className="shrink-0">
                {section.icon}
              </span>
              <span>{section.label}</span>
              {section.hasError && (
                <span
                  aria-label="存在错误"
                  className="size-1.5 rounded-full bg-danger-500"
                />
              )}
            </a>
          )
        })}
      </nav>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1 space-y-6">
          {children}
          <div className="lg:hidden">{sidebarFooter}</div>
        </div>

        <aside className="sticky top-20 hidden w-64 shrink-0 self-start space-y-4 lg:block">
          <Card className="w-full">
            <CardBody className="p-4 space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <ListTree className="size-4 text-primary" aria-hidden="true" />
                <span>表单目录</span>
              </h2>

              <nav aria-label="表单目录">
                <ul className="space-y-1">
                  {sections.map((section) => {
                    const isActive = activeId === section.id
                    return (
                      <li key={section.id}>
                        <a
                          href={`#${section.id}`}
                          onClick={(event) => {
                            event.preventDefault()
                            scrollToSection(section.id)
                          }}
                          aria-current={isActive ? 'location' : undefined}
                          className={cn(
                            'flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors',
                            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                            isActive
                              ? 'bg-primary/10 font-medium text-primary'
                              : 'text-default-600 hover:bg-default-100 hover:text-foreground'
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={cn(
                                'shrink-0',
                                isActive ? 'text-primary' : 'text-default-500'
                              )}
                            >
                              {section.icon}
                            </span>
                            <span className="truncate">{section.label}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            {section.badge && (
                              <span className="rounded-full bg-default-100 px-1.5 py-0.5 text-xs text-default-500">
                                {section.badge}
                              </span>
                            )}
                            {section.hasError && (
                              <span
                                title="此分区存在校验错误"
                                className="size-2 rounded-full bg-danger-500"
                              />
                            )}
                          </span>
                        </a>
                      </li>
                    )
                  })}
                </ul>
              </nav>
            </CardBody>
          </Card>

          <Card className="w-full">
            <CardBody className="p-4 space-y-4">{sidebarFooter}</CardBody>
          </Card>
        </aside>
      </div>
    </div>
  )
}
