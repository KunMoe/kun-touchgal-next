import { ADMIN_DLSITE_CONFIG_CACHE_DURATION } from '~/config/cache'
import { kunLog } from '~/lib/log.server'
import { getKv, setKv } from '~/lib/redis'
import { prisma } from '~/prisma/index'
import type { AdminDlsiteConfig } from '~/types/api/admin'

export const ADMIN_DLSITE_REDIS_KEY = 'admin:config:dlsite'
export const ADMIN_DLSITE_SETTING_KEY = 'dlsite'

// 出厂默认: 两项都没配。没有推广 ID 时游戏的 DLsite 购买链接不带推广参数, 没有优惠券链接时不出「领取优惠券」
export const kunFactoryDlsiteConfig: AdminDlsiteConfig = {
  couponLink: '',
  affiliateId: ''
}

export const getDlsiteConfig = async () => {
  const dlsiteJson = await getKv(ADMIN_DLSITE_REDIS_KEY)
  if (dlsiteJson) {
    return JSON.parse(dlsiteJson) as AdminDlsiteConfig
  }

  // 事实源在 admin_setting 表; Redis 仅作缓存, 从未保存过时用出厂默认
  const setting = await prisma.orm.public.admin_setting
    .where({ key: ADMIN_DLSITE_SETTING_KEY })
    .first()
  if (setting) {
    const config = setting.value as unknown as AdminDlsiteConfig
    await setKv(
      ADMIN_DLSITE_REDIS_KEY,
      JSON.stringify(config),
      ADMIN_DLSITE_CONFIG_CACHE_DURATION
    )
    return config
  }

  await setKv(
    ADMIN_DLSITE_REDIS_KEY,
    JSON.stringify(kunFactoryDlsiteConfig),
    ADMIN_DLSITE_CONFIG_CACHE_DURATION
  )
  return kunFactoryDlsiteConfig
}

// 面向访客的读取 (游戏页的购买菜单) 用这个: 读不到设置时按出厂默认 (没配置) 渲染, 页面不因它失败。
// 后台设置页不用它: 那里读到的值会被表单整份存回去, 读不到就该报错 (getDlsiteConfig 原样抛出)
export const getDlsiteConfigOrFactory = (): Promise<AdminDlsiteConfig> =>
  getDlsiteConfig().catch((error) => {
    kunLog('site.dlsite_config_fallback', {}, error)
    return kunFactoryDlsiteConfig
  })
