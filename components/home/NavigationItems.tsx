'use client'

// 这里直接用 HeroUI 的 Button: as={HeroUI 的 Link} 会并进 Link 自己的类名, 跳转走 HeroUIProvider 的
// navigate、不像 next/link 那样预取, 换成 KunLinkButton 不是逐像素等价的, 留到换实现时对着对照页一起改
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
