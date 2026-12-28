import Link from 'next/link'
import { buildAdminResourceLink } from './contentLink'
import type { ComponentProps } from 'react'
import type { AdminResource } from '~/types/api/admin'

// 资源标题是选填的, 约五分之一的资源没有: 没有标题也要有可点的文字
export const AdminResourceName = ({
  resource,
  linkProps
}: {
  resource: Pick<AdminResource, 'id' | 'uniqueId' | 'status' | 'name'>
  linkProps?: Pick<ComponentProps<typeof Link>, 'onClick' | 'onKeyDown'>
}) => {
  const label = resource.name || '未填写标题'
  const link = buildAdminResourceLink(resource)
  return link ? (
    <Link
      {...linkProps}
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      prefetch={false}
      className="hover:text-primary-500 transition-colors"
    >
      {label}
    </Link>
  ) : (
    label
  )
}
