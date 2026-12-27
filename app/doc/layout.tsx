import { ReactNode } from 'react'
import { KunSidebar } from '~/components/doc/Sidebar'
import { getDirectoryTree } from '~/lib/mdx/directoryTree'

interface LayoutProps {
  children: ReactNode
}

export default function Layout({ children }: LayoutProps) {
  const tree = getDirectoryTree()

  return (
    <div className="my-4 flex w-full items-start gap-6">
      <KunSidebar tree={tree} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
