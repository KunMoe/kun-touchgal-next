'use client'

import { Link } from '@heroui/react'
import { useUserStore } from '~/store/userStore'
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
  const userConfig = useUserStore((state) => state.user)
  const navigation = resolveKunLinkNavigation(link, userConfig)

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
