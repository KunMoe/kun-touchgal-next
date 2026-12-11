'use client'

import Link from 'next/link'
import { KunLinkButton } from '~/components/ui/LinkButton'
import {
  Navbar,
  NavbarBrand,
  NavbarContent,
  NavbarItem,
  NavbarMenu,
  NavbarMenuItem,
  NavbarMenuToggle
} from '~/components/ui/Navbar'
import { GALLERY_LOGO_SRC } from './media'

// 顶栏 (components/kun/top-bar/TopBar.tsx) 的游客形态, 整棵树照抄: 菜单与切换按钮离开 Navbar 会抛错,
// 宽度也不能另定 (nav 是 w-full, 里面的 header 是 max-w-[1280px] mx-auto, sm / lg 断点看视口)。
// 受控, 回调是空函数: 截图时按下切换按钮也不会开关菜单。站点上的 next/image 换成同尺寸的普通 img
// (对照页只从 components/ui 取组件), 标志图是本地的替身
const noop = () => {}

// constants/top-bar.ts
const NAV_ITEMS = [
  { name: '游戏下载', href: '/galgame' },
  { name: '游戏标签', href: '/tag' },
  { name: '游戏会社', href: '/company' },
  { name: '帮助文档', href: '/doc' }
]

const MOBILE_NAV_ITEMS = [
  ...NAV_ITEMS,
  { name: '下载资源列表', href: '/resource' },
  { name: '联系我们', href: '/doc/notice/feedback' }
]

// 当前在「游戏下载」页: 那一项 isActive, 链接是 text-primary
const ACTIVE_HREF = '/galgame'

const LOGIN_HREF = '/login?from=%2Fgalgame'

export const GalleryTopBar = ({
  isMenuOpen,
  withMenu = true
}: {
  isMenuOpen: boolean
  // 只看切换按钮的格子不挂菜单 (菜单是铺满视口的 fixed 弹层)
  withMenu?: boolean
}) => (
  <Navbar
    maxWidth="xl"
    isMenuOpen={isMenuOpen}
    onMenuOpenChange={noop}
    classNames={{ wrapper: 'px-3 sm:px-6' }}
  >
    <NavbarContent className="sm:hidden" justify="start">
      <li className="h-full">
        <NavbarMenuToggle />
      </li>
    </NavbarContent>

    <div className="flex items-center gap-2">
      {/* components/kun/top-bar/Brand.tsx */}
      <NavbarBrand className="hidden sm:flex">
        <Link className="flex items-center" href="/">
          <img
            src={GALLERY_LOGO_SRC}
            alt=""
            width={32}
            height={32}
            className="shrink-0"
          />
          <p className="ml-4 mr-2 font-bold text-inherit">TouchGal</p>
        </Link>
      </NavbarBrand>

      <NavbarContent className="hidden gap-3 sm:flex">
        {NAV_ITEMS.map((item) => (
          <NavbarItem key={item.href} isActive={ACTIVE_HREF === item.href}>
            <Link
              className={
                ACTIVE_HREF === item.href ? 'text-primary' : 'text-foreground'
              }
              href={item.href}
            >
              {item.name}
            </Link>
          </NavbarItem>
        ))}
      </NavbarContent>
    </div>

    {/* components/kun/top-bar/User.tsx 的游客入口 (搜索、随机、主题切换不在这一批) */}
    <NavbarContent as="div" className="items-center" justify="end">
      <NavbarContent justify="end">
        <NavbarItem className="hidden lg:flex">
          <Link href={LOGIN_HREF}>登录</Link>
        </NavbarItem>
        <NavbarItem>
          <KunLinkButton
            color="primary"
            href="/register"
            variant="flat"
            className="hidden lg:flex"
          >
            注册
          </KunLinkButton>
        </NavbarItem>
        <NavbarItem className="flex lg:hidden">
          <KunLinkButton color="primary" href={LOGIN_HREF} variant="flat">
            登录
          </KunLinkButton>
        </NavbarItem>
      </NavbarContent>
    </NavbarContent>

    {/* components/kun/top-bar/KunMobileMenu.tsx */}
    {withMenu && (
      <NavbarMenu className="space-y-4">
        <NavbarMenuItem>
          <Link className="flex items-center" href="/">
            <img src={GALLERY_LOGO_SRC} alt="" width={50} height={50} />
            <p className="ml-4 mr-2 text-3xl font-bold">TouchGal</p>
          </Link>
        </NavbarMenuItem>

        {MOBILE_NAV_ITEMS.map((item, index) => (
          <NavbarMenuItem key={index}>
            <Link className="w-full font-semibold" href={item.href}>
              {item.name}
            </Link>
          </NavbarMenuItem>
        ))}
      </NavbarMenu>
    )}
  </Navbar>
)
