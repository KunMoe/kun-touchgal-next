import 'server-only'

import { getRedirectConfigOrFactory } from '~/app/api/admin/setting/redirect/getRedirectConfig'

// 跳转页倒计时的秒数 (后台的外链跳转设置)。读不到设置时按出厂默认: 这一页在下载的必经之路上,
// 不能因为配置读取失败而打不开
export const kunGetActions = async () => {
  const { delaySeconds } = await getRedirectConfigOrFactory()
  return delaySeconds
}
