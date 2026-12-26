import Link from 'next/link'
import React, { FC } from 'react'

interface CustomLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string
}

export const KunLink: FC<CustomLinkProps> = ({ href, children, ...props }) => {
  if (href.startsWith('/')) {
    // 只有文档之间的链接指向静态页, 其余站内地址是动态页, 不预取
    return (
      <Link
        href={href}
        prefetch={href.startsWith('/doc/') ? 'auto' : false}
        {...props}
      >
        {children}
      </Link>
    )
  }

  if (href.startsWith('#')) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    )
  }

  return (
    <a target="_blank" rel="noopener noreferrer" href={href} {...props}>
      {children}
    </a>
  )
}
