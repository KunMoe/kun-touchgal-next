'use client'

// HeroUI 的 Card。调用点 (服务端与客户端模块都一样) 从这里拿, 不直接从 '@heroui/react' 导入
// (lint 的 kun/inv-heroui-06): 换 HeroUI 的实现时只改 components/ui/ 这一层。
// 服务端图里的模块经这个 'use client' 模块拿到的确定是客户端引用
// (理由与执法在 __tests__/server-graph-heroui.test.ts)。
// 写成先 import 再 export: 'use client' 模块的导出要逐个列出来
import { Card, CardBody, CardFooter, CardHeader } from '@heroui/react'
import Link from 'next/link'
import type { ReactNode } from 'react'

export { Card, CardBody, CardFooter, CardHeader }

// 整张卡片是一个 next/link 的 <a> 时用这个, 调用点不写 isPressable as={Link}: 换实现时只改这里。
// 与 KunLinkButton 同理, props 是可序列化值的白名单 (服务端模块里也能用, 函数 prop 过不了 RSC 边界)
interface KunCardLinkProps {
  href: string
  prefetch?: boolean
  target?: string
  rel?: string
  className?: string
  children?: ReactNode
}

export const KunCardLink = (props: KunCardLinkProps) => {
  return <Card isPressable as={Link} {...props} />
}
