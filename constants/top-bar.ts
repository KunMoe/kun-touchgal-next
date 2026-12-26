export interface KunNavItem {
  name: string
  href: string
  // 构建期生成的静态页 (/doc): 只有指向它们的链接才预取, 其余是动态页
  isStatic?: boolean
}

export const kunNavItem: KunNavItem[] = [
  {
    name: '游戏下载',
    href: '/galgame'
  },
  {
    name: '游戏标签',
    href: '/tag'
  },
  {
    name: '游戏会社',
    href: '/company'
  },
  {
    name: '帮助文档',
    href: '/doc',
    isStatic: true
  }
]

export const kunMobileNavItem: KunNavItem[] = [
  ...kunNavItem,
  {
    name: '下载资源列表',
    href: '/resource'
  },
  {
    name: '联系我们',
    href: '/doc/notice/feedback',
    isStatic: true
  }
]
