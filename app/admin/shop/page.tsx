import { ShopAdminContainer } from '~/components/admin/shop/Container'
import { kunMetadata } from './metadata'
import { kunGetShopOffers } from './actions'
import { ErrorComponent } from '~/components/error/ErrorComponent'
import type { Metadata } from 'next'

export const revalidate = 0

export const metadata: Metadata = kunMetadata

export default async function Kun() {
  const response = await kunGetShopOffers()
  if (typeof response === 'string') {
    return <ErrorComponent error={response} />
  }

  return <ShopAdminContainer initialOffers={response} />
}
