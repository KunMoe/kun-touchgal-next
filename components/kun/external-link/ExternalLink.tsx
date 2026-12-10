'use client'

import { Link } from '~/components/ui/Link'
import type { LinkProps } from '~/components/ui/Link'
import { useKunExternalLinkPolicy } from '~/store/siteConfigStore'
import { resolveKunLinkNavigation } from '~/utils/kunLinkNavigation'
import type { ReactNode } from 'react'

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
