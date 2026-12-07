import 'server-only'

import { verifyHeaderCookie } from '~/utils/actions/verifyHeaderCookie'
import { getCreatorEligibility } from '~/server/ticket/creatorApplication'

export const kunGetActions = async () => {
  const payload = await verifyHeaderCookie()
  return getCreatorEligibility(payload?.uid ?? null)
}
