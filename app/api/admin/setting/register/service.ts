import { getKv } from '~/lib/redis'
import { KUN_DISABLE_REGISTER_KEY } from '~/config/redis'

export const getDisableRegisterStatus = async () => {
  const isDisableRegister = await getKv(KUN_DISABLE_REGISTER_KEY)
  return {
    disableRegister: !!isDisableRegister
  }
}
