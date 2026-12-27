'use client'

import { KunButton } from '~/components/ui/Button'
import { ArrowUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { kunScrollBehavior } from '~/utils/kunMotion'

export const KunBackToTop = () => {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      setShow(window.scrollY > 400)
    }

    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: kunScrollBehavior()
    })
  }

  if (!show) {
    return null
  }

  return (
    // z-20: 压在页面内容上, 但要在顶栏 (z-40) 与窄屏导航菜单 (z-30) 之下。菜单开着时页面是 inert 的,
    // 浮在菜单上面就成了看得见、点不动的按钮
    <KunButton
      isIconOnly
      color="primary"
      className="fixed z-20 bottom-12 right-6"
      onPress={scrollToTop}
      aria-label="Back to top"
    >
      <ArrowUp className="w-6 h-6" />
    </KunButton>
  )
}
