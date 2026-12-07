import factory from './redirect.json'
import type { AdminRedirectConfig } from '~/types/api/admin'

// 外链跳转设置的出厂默认 (后台从未保存过、或读不到已保存的设置时用), 全仓只有 redirect.json 这一份。
// 类型标注让它的键名与 AdminRedirectConfig 对不上时编译不过: 键名漂移过一次 (JSON 里写成 enabled,
// 读的人按 enableRedirect 读了 15 个月)
export const kunFactoryRedirectConfig: AdminRedirectConfig = factory
