import { describe, expect, it } from 'vitest'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { kunBreadcrumbJsonLd, kunWebSiteJsonLd } from '~/utils/structuredData'

const ORIGIN = kunMoyuMoe.domain.main

describe('kunWebSiteJsonLd', () => {
  it('站点名是短名字, 地址与首页的 canonical 相同', () => {
    expect(kunWebSiteJsonLd()).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'TouchGal',
      url: ORIGIN
    })
  })
})

describe('kunBreadcrumbJsonLd', () => {
  it('作品页: 只取作品名, 不带别名与平台', () => {
    expect(
      kunBreadcrumbJsonLd('/a555829b', '某作品 | 某别名 | PC 游戏')
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Galgame',
          item: `${ORIGIN}/galgame`
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: '某作品',
          item: `${ORIGIN}/a555829b`
        }
      ]
    })
  })

  it.each([
    ['/company/8', 'Key', ['游戏会社', '/company'], ['Key', '/company/8']],
    [
      '/doc/notice/role',
      '角色说明',
      ['帮助文档', '/doc'],
      ['角色说明', '/doc/notice/role']
    ]
  ])('%s', (pathname, title, ...expected) => {
    expect(
      kunBreadcrumbJsonLd(pathname, title)?.itemListElement.map((entry) => [
        entry.name,
        entry.item
      ])
    ).toEqual(expected.map(([name, path]) => [name, ORIGIN + path]))
  })

  // Google 要求至少两级; 对访客屏蔽的作品传来的是空标题
  it('标题为空时不输出', () => {
    expect(kunBreadcrumbJsonLd('/a555829b', '')).toBeNull()
  })
})
