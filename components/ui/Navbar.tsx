'use client'

// HeroUI 的 Navbar 族。调用点从这里拿, 不直接从 '@heroui/react' 导入
// (lint 的 kun/inv-heroui-06): 换 HeroUI 的实现时只改 components/ui/ 这一层。
// 只在客户端模块里用: 它按子元素的类型认子项, 服务端组件把子项传进来时子项还只是 lazy 引用、
// 认不出来, 要连同子项整段放进一个 'use client' 模块 (执法在 __tests__/server-graph-heroui.test.ts)。
// 写成先 import 再 export: 'use client' 模块的导出要逐个列出来
import {
  Navbar,
  NavbarBrand,
  NavbarContent,
  NavbarItem,
  NavbarMenu,
  NavbarMenuItem,
  NavbarMenuToggle
} from '@heroui/react'

export {
  Navbar,
  NavbarBrand,
  NavbarContent,
  NavbarItem,
  NavbarMenu,
  NavbarMenuItem,
  NavbarMenuToggle
}
