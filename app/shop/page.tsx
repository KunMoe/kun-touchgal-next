import { ShopContainer } from '~/components/shop/Container'
import { kunMetadata } from './metadata'
import { kunGetActions } from './actions'
import type { Metadata } from 'next'

export const metadata: Metadata = kunMetadata

export default async function Kun() {
  const data = await kunGetActions()

  return <ShopContainer data={data} />
}
