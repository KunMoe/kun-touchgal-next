'use client'

import Link from 'next/link'
import { useLayoutEffect } from 'react'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import { NAVBAR_CASE_IDS } from './navbarCases'
import { GalleryTopBar } from './navbarTree'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'
import type { NavbarCaseId } from './navbarCases'

// 顶栏下面的页面内容: 顶栏与菜单都是半透明加背景模糊 (bg-background/70 backdrop-blur), 要盖在东西上才看得出来
const GRADIENTS = [
  'linear-gradient(135deg, #93c5fd, #f9a8d4)',
  'linear-gradient(135deg, #fde68a, #86efac)',
  'linear-gradient(135deg, #c4b5fd, #67e8f9)'
]

const PageBody = ({ caseId }: { caseId: NavbarCaseId }) => (
  <main className="gallery-page">
    <h1>navbar/{caseId}</h1>
    {GRADIENTS.concat(GRADIENTS).map((gradient, index) => (
      <section key={index}>
        <p>顶栏下面的页面内容, 第 {index + 1} 段。</p>
        <div
          className="mt-4 h-40 rounded-xl"
          style={{ backgroundImage: gradient }}
        />
      </section>
    ))}
  </main>
)

// 页面滚下去一段: 内容从吸顶的顶栏下面经过
const ScrolledWindow = ({ top }: { top: number }) => {
  useLayoutEffect(() => {
    window.scrollTo({ top, behavior: 'instant' })
  }, [top])
  return null
}

// data-subject: shoot.mjs 等它出现, 并记录它所在的整棵子树的样式 (缺省是弹窗的 [role="dialog"])。
// 打开的菜单只在窄屏截: 宽屏上开关是隐藏的, 菜单开着的样子不会出现 (nav 宽度一变就关)。
// 菜单展开是 300ms 的高度动画, 截图前至少等 350ms (data-wait-ms)
const CASES: Record<
  NavbarCaseId,
  {
    isMenuOpen: boolean
    subject: string
    viewports?: string
    waitMs?: number
    scrollTop?: number
  }
> = {
  topbar: { isMenuOpen: false, subject: 'nav' },
  'topbar-scrolled': { isMenuOpen: false, subject: 'nav', scrollTop: 160 },
  'menu-open': {
    isMenuOpen: true,
    subject: 'nav, ul[data-open]',
    viewports: '390x844',
    waitMs: 400
  }
}

const isCaseId = (value: string): value is NavbarCaseId =>
  (NAVBAR_CASE_IDS as readonly string[]).includes(value)

export const NavbarFamily = ({ caseId }: { caseId: string | null }) => {
  if (caseId === null || !isCaseId(caseId)) {
    return (
      <main className="gallery-page gallery-index">
        <h1>navbar</h1>
        <p>
          {NAVBAR_CASE_IDS.map((id) => (
            <Link key={id} href={`/navbar?case=${id}`}>
              {id}
            </Link>
          ))}
        </p>
      </main>
    )
  }
  const item = CASES[caseId]
  return (
    <div
      data-viewport-case={`navbar/${caseId}`}
      data-states=""
      data-subject={item.subject}
      data-viewports={item.viewports}
      data-wait-ms={item.waitMs}
    >
      <GalleryTopBar isMenuOpen={item.isMenuOpen} />
      <PageBody caseId={caseId} />
      {item.scrollTop !== undefined && <ScrolledWindow top={item.scrollTop} />}
    </div>
  )
}

// 窄屏的菜单开关, 裁成顶栏左上角的一小块: 外层只露出 64px 宽、顶栏上下各多 4px (开关的焦点环画在盒子外
// 2 + 2px), 里层与视口同宽, 顶栏照视口宽排版 (定宽的盒子会改变它的排版)。
// 打开的那一格不挂菜单: 菜单是铺满视口的 fixed 弹层, 会盖住整页; 开关的 X 只看 data-open
const TOGGLE_CROP = {
  height: 72,
  paddingTop: 4,
  boxSizing: 'border-box',
  overflow: 'hidden'
} as const

const VIEWPORT_WIDE = { width: '100vw' } as const

const ToggleCrop = ({ isMenuOpen }: { isMenuOpen: boolean }) => (
  <div style={TOGGLE_CROP}>
    <div style={VIEWPORT_WIDE}>
      <GalleryTopBar isMenuOpen={isMenuOpen} withMenu={!isMenuOpen} />
    </div>
  </div>
)

const toggle: GalleryCase[] = [
  {
    id: 'toggle-closed',
    states: BUTTON_STATES,
    node: <ToggleCrop isMenuOpen={false} />
  },
  { id: 'toggle-open', node: <ToggleCrop isMenuOpen /> }
].map((item) => ({ width: 80, padding: 8, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'toggle', title: '窄屏的菜单开关 (裁左上角)', cases: toggle }
]

export const NavbarToggleFamily = () => (
  <GalleryCells
    family="navbar-toggle"
    groups={GROUPS}
    viewports={['390x844']}
  />
)
