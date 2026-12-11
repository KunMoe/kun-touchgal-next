'use client'

import Link from 'next/link'
import {
  BadgeCheck,
  BookOpen,
  ChevronRight,
  FileText,
  FolderOpen,
  MessageSquare,
  ShieldCheck,
  Star,
  TriangleAlert,
  Users,
  X
} from 'lucide-react'
import { KunButton } from '~/components/ui/Button'
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerHeader
} from '~/components/ui/Drawer'
import { Link as KunLink } from '~/components/ui/Link'
import { DRAWER_CASE_IDS } from './drawerCases'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { DrawerCaseId } from './drawerCases'

const noop = () => {}

// components/admin/SidebarContent.tsx 的导航 (节选两组), 「评论管理」是当前页。链接一律指向对照页的目录
// (指向不存在的地址时, 生产构建的预取会请求它)
const ADMIN_GROUPS: readonly {
  label: string
  items: readonly { name: string; icon: LucideIcon; active?: boolean }[]
}[] = [
  {
    label: '内容审核',
    items: [
      { name: 'AI 审核管理', icon: ShieldCheck },
      { name: '评论举报管理', icon: TriangleAlert }
    ]
  },
  {
    label: '用户与创作者',
    items: [
      { name: '用户管理', icon: Users },
      { name: '创作者申请', icon: BadgeCheck }
    ]
  },
  {
    label: '资源与作品',
    items: [
      { name: '评论管理', icon: MessageSquare, active: true },
      { name: '评价管理', icon: Star }
    ]
  }
]

const adminNav = (
  <nav className="flex-1 space-y-5 overflow-y-auto p-4 pl-0">
    {ADMIN_GROUPS.map((group) => (
      <div key={group.label}>
        <p className="mb-1 px-4 text-xs font-semibold text-default-600">
          {group.label}
        </p>
        <ul className="space-y-1">
          {group.items.map((item) => {
            const Icon = item.icon
            return (
              <li key={item.name}>
                <Link
                  href="/"
                  className={`flex items-center gap-3 rounded-xl px-4 py-2 transition-colors ${
                    item.active
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-default-100'
                  }`}
                >
                  <Icon size={20} />
                  <span>{item.name}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    ))}
  </nav>
)

// components/doc/SideTreeItem.tsx 的目录树 (静态展开): 类名是它经 cn 合并之后的结果
const TREE_ITEM =
  'flex min-h-10 w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 motion-reduce:transition-none'
const TREE_ACTIVE =
  'bg-primary-500/10 font-medium text-primary-600 ring-1 ring-inset ring-primary-500/20 dark:text-primary-400'
const TREE_IN_ACTIVE = 'bg-default-100/70 font-medium text-foreground'
const TREE_IDLE = 'text-default-600 hover:bg-default-100 hover:text-foreground'
const TREE_CHILDREN =
  'grid overflow-hidden transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none'

const treeDirectory = (
  label: string,
  level: number,
  isOpen: boolean,
  inActiveTree: boolean,
  children: ReactNode
) => (
  <nav className="select-none">
    <button
      type="button"
      className={`${TREE_ITEM} ${level === 0 ? 'mt-0' : 'mt-1'} ${inActiveTree ? TREE_IN_ACTIVE : TREE_IDLE}`}
      style={{ paddingLeft: `${level * 12 + 12}px` }}
      aria-expanded={isOpen}
    >
      <ChevronRight
        className={`size-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none${isOpen ? ' rotate-90' : ''}`}
      />
      <FolderOpen className="size-4 shrink-0 text-warning" />
      <span className="min-w-0 text-wrap">{label}</span>
    </button>
    <div
      className={`${TREE_CHILDREN} ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  </nav>
)

const treeFile = (label: string, level: number, isActive: boolean) => (
  <nav className="select-none">
    <Link
      href="/"
      className={`${TREE_ITEM} ${level === 0 ? 'mt-0' : 'mt-1'} ${isActive ? TREE_ACTIVE : TREE_IDLE}`}
      style={{ paddingLeft: `${level * 12 + 12}px` }}
      aria-current={isActive ? 'page' : undefined}
    >
      <FileText className="ml-5 size-4 shrink-0 text-primary" />
      <span className="min-w-0 text-wrap">{label}</span>
    </Link>
  </nav>
)

const docTree = (
  <div className="space-y-1">
    {treeDirectory(
      '站点公告',
      0,
      true,
      true,
      <>
        {treeFile('使用须知', 1, false)}
        {treeFile('反馈与帮助', 1, true)}
      </>
    )}
    {treeDirectory('资源下载', 0, false, false, treeFile('下载说明', 1, false))}
    {treeFile('关于本站', 0, false)}
  </div>
)

const CASES: Record<DrawerCaseId, ReactNode> = {
  // components/admin/Sidebar.tsx 的窄屏抽屉 (left, xs, 带关闭按钮)
  'admin-sidebar': (
    <Drawer isOpen onOpenChange={noop} placement="left" size="xs">
      <DrawerContent>
        <DrawerHeader className="flex flex-col gap-1">管理面板</DrawerHeader>
        <DrawerBody>{adminNav}</DrawerBody>
      </DrawerContent>
    </Drawer>
  ),
  // components/doc/Sidebar.tsx 的窄屏目录 (hideCloseButton, 自己画的圆角外框与关闭按钮)
  'doc-sidebar-hide-close': (
    <Drawer
      hideCloseButton
      isOpen
      onOpenChange={noop}
      placement="left"
      size="xs"
    >
      <DrawerContent className="m-3 h-[calc(100dvh-1.5rem)] overflow-hidden rounded-[22px] border border-default-200/60 bg-background shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
        <DrawerHeader className="p-0">
          <div className="mx-3 mt-3 flex min-h-12 flex-1 items-center gap-2 rounded-2xl bg-primary-500/10 px-3">
            <KunLink
              color="foreground"
              href="/"
              className="flex min-w-0 flex-1 items-center gap-2 text-lg font-semibold"
            >
              <BookOpen className="size-5 shrink-0 text-primary-500" />
              <span>帮助文档</span>
            </KunLink>
            <KunButton
              isIconOnly
              aria-label="关闭文档目录"
              className="size-8 min-w-8 shrink-0"
              radius="full"
              variant="light"
              onPress={noop}
            >
              <X className="size-4" />
            </KunButton>
          </div>
        </DrawerHeader>
        <DrawerBody className="min-h-0 px-3 pb-4 pt-3 scrollbar-hide">
          {docTree}
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  )
}

const isCaseId = (value: string): value is DrawerCaseId =>
  (DRAWER_CASE_IDS as readonly string[]).includes(value)

export const DrawerFamily = ({ caseId }: { caseId: string | null }) => {
  if (caseId === null || !isCaseId(caseId)) {
    return (
      <main className="gallery-page gallery-index">
        <h1>drawer</h1>
        <p>
          {DRAWER_CASE_IDS.map((id) => (
            <Link key={id} href={`/drawer?case=${id}`}>
              {id}
            </Link>
          ))}
        </p>
      </main>
    )
  }
  return (
    // 抽屉下面垫一段固定的页面内容 (同 modal.tsx): 遮罩要盖在东西上才看得出来
    <main
      className="gallery-page"
      data-viewport-case={`drawer/${caseId}`}
      data-states=""
    >
      <h1>drawer/{caseId}</h1>
      <p>抽屉下面的页面内容。</p>
      <div
        className="mt-4 h-40 rounded-xl"
        style={{ backgroundImage: 'linear-gradient(135deg, #93c5fd, #f9a8d4)' }}
      />
      {CASES[caseId]}
    </main>
  )
}
