'use client'

// 这里直接用 HeroUI 的 Button: as={Link} (components/ui/Link) 会并进 Link 自己的类名, 站内地址经 Link 里的
// next/link 跳转、不预取 (Link 的 prefetch 默认 false), 换成 KunLinkButton 不是逐像素等价的, 留到换实现时对着对照页一起改
import { Button } from '@heroui/react'
import { Link } from '~/components/ui/Link'
import { homeNavigationItems } from '~/constants/home'

interface Props {
  buttonSize: 'sm' | 'md' | 'lg'
}

export const KunHomeNavigationItems = ({ buttonSize }: Props) => {
  return (
    <>
      {homeNavigationItems.map((item) => (
        <Button
          key={item.label}
          as={Link}
          href={item.href}
          startContent={<item.icon className="w-5 h-5" />}
          className="w-full shadow-md opacity-70"
          color={item.color}
          variant="flat"
          size={buttonSize}
          isExternal={item.isExternal}
        >
          {item.label}
        </Button>
      ))}
    </>
  )
}
