import { Card, CardBody } from '~/components/ui/Card'
import { cn } from '~/utils/cn'
import type { ReactNode } from 'react'

interface Props {
  id: string
  bodyClassName?: string
  children: ReactNode
}

// 表单分区卡片: 统一使用 overflow-clip + CardBody overflow-visible, 避免成为滚动容器
// (简介编辑器的工具栏与代码模式的搜索面板依赖 position: sticky 贴住视口, 见 intro-editor.md)
export const EditSectionCard = ({ id, bodyClassName, children }: Props) => {
  return (
    <section id={id} className="scroll-mt-20">
      <Card className="w-full overflow-clip">
        <CardBody
          className={cn('overflow-visible p-4 sm:p-6 space-y-6', bodyClassName)}
        >
          {children}
        </CardBody>
      </Card>
    </section>
  )
}
