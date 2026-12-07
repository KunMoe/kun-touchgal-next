'use client'

import { Link } from '@heroui/react'
import { useKunExternalLinkPolicy } from '~/store/siteConfigStore'
import { resolveKunLinkNavigation } from '~/utils/kunLinkNavigation'
import type { ReactNode } from 'react'
import type { LinkProps } from '@heroui/react'

interface Props extends LinkProps {
  link: string
  children?: ReactNode
  showAnchorIcon?: boolean
}

export const KunExternalLink = ({
  link,
  children,
  isDisabled,
  showAnchorIcon = true,
  ...props
}: Props) => {
  const policy = useKunExternalLinkPolicy()
  const navigation = resolveKunLinkNavigation(link, policy)

  return (
    <Link
      {...props}
      isDisabled={!navigation || isDisabled}
      isExternal={navigation?.openInNewTab ?? false}
      showAnchorIcon={showAnchorIcon}
      href={navigation?.href}
    >
      {children}
    </Link>
  )
}
