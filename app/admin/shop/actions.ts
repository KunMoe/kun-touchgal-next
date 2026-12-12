import 'server-only'

import { listAdminShopOffers } from '~/app/api/admin/shop/_offers'
import { verifySuperAdmin } from '~/utils/actions/parseSuperAdminAction'

export const kunGetShopOffers = async () => {
  const error = await verifySuperAdmin()
  if (error) {
    return error
  }

  return listAdminShopOffers()
}
