import { kunMoyuMoe } from '~/config/moyu-moe'
import { createBreadcrumbItem } from '~/constants/routes/routes'

// 给搜索引擎的结构化数据 (schema.org), 由 components/kun/JsonLd.tsx 写进页面。
// 地址都是规范域名下的绝对地址, 与 canonical、站点地图同一个来源
const SCHEMA_CONTEXT = 'https://schema.org'
const origin = kunMoyuMoe.domain.main

// 搜索结果里的站点名, 只在首页输出。url 的写法与首页解析出的 canonical 相同 (不带斜杠)
export const kunWebSiteJsonLd = () => ({
  '@context': SCHEMA_CONTEXT,
  '@type': 'WebSite',
  name: kunMoyuMoe.titleShort,
  url: origin
})

// 搜索结果里代替地址显示的层级。层级与名称直接取可见面包屑的那一份 (createBreadcrumbItem),
// pathname 与 title 传交给 KunBreadcrumbTitle 的同一对值。
// 标题为空 (对访客屏蔽的作品) 时它塌缩成一级, 少于两级不构成面包屑, 返回 null
export const kunBreadcrumbJsonLd = (pathname: string, title: string) => {
  const items = createBreadcrumbItem(pathname, {}, title)
  if (items.length < 2) {
    return null
  }

  return {
    '@context': SCHEMA_CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.label,
      item: `${origin}${item.href}`
    }))
  }
}
