import { describe, expect, it } from 'vitest'
import {
  LEGACY_RESOURCE_LINK_SECTIONS,
  buildCommentLink,
  buildFavoriteNotificationLink,
  buildRatingLink,
  buildResourceCommentLinkPrefix,
  buildResourceDetailPath,
  buildResourceLink,
  buildResourceSectionLink,
  getSelectedTab,
  hasTabDeepLink,
  parseDeepLinkId,
  readPatchTabTargets,
  resolveTargetSection,
  resourceLikeLinkVariants,
  type PatchTabKey,
  type PatchTabTargets
} from '~/utils/patch/patchLink'

// 写进 user_message.link 的链接落库之后不随代码升级: 构造器的输出是清理键与去重键, 改一个字节
// 存量行就静默失配。所以这里断言完整字符串, 再把 git 历史上写入过的每一种形态交给今天的解析器,
// 断言仍落到正确的页签与目标。新增一种目标就加一个构造器和一行金样

const parse = (link: string) => {
  const url = new URL(link, 'https://kun.invalid')
  return { pathname: url.pathname, searchParams: url.searchParams }
}

const NO_TARGET: PatchTabTargets = {
  commentId: null,
  ratingId: null,
  resourceId: null,
  resourceSection: null
}

interface PatchPageForm {
  form: string
  // 今天仍由构造器写出的形态; 只剩存量行的形态没有构造器
  built?: string
  link: string
  tab: PatchTabKey
  deepLink: boolean
  targets: PatchTabTargets
}

const PATCH_PAGE_FORMS: PatchPageForm[] = [
  {
    form: '早期的点赞 / 评论通知只链到游戏页',
    link: '/kun123',
    tab: 'introduction',
    deepLink: false,
    targets: NO_TARGET
  },
  {
    form: '游戏评论',
    built: buildCommentLink('kun123', 11, null),
    link: '/kun123?tab=comments&commentId=11',
    tab: 'comments',
    deepLink: true,
    targets: { ...NO_TARGET, commentId: 11 }
  },
  {
    form: '评价',
    built: buildRatingLink('kun123', 5),
    link: '/kun123?tab=rating&ratingId=5',
    tab: 'rating',
    deepLink: true,
    targets: { ...NO_TARGET, ratingId: 5 }
  },
  {
    form: '资源 (T55 之后不带分区)',
    built: buildResourceLink('kun123', 6),
    link: '/kun123?tab=resources&resourceId=6',
    tab: 'resources',
    deepLink: true,
    targets: { ...NO_TARGET, resourceId: 6 }
  },
  {
    form: '资源 (T55 之前带写入时的分区)',
    link: '/kun123?tab=resources&resourceSection=patch&resourceId=6',
    tab: 'resources',
    deepLink: true,
    targets: { ...NO_TARGET, resourceId: 6, resourceSection: 'patch' }
  },
  {
    form: '被拒绝的资源 (资源已删, 只剩分区)',
    built: buildResourceSectionLink('kun123', 'galgame'),
    link: '/kun123?tab=resources&resourceSection=galgame',
    tab: 'resources',
    deepLink: true,
    targets: { ...NO_TARGET, resourceSection: 'galgame' }
  },
  {
    form: '收藏 (folderId 只作去重 / 清理键)',
    built: buildFavoriteNotificationLink('kun123', 3),
    link: '/kun123?folderId=3',
    tab: 'introduction',
    deepLink: false,
    targets: NO_TARGET
  },
  {
    form: '03-02~03-20 的评论举报消息',
    link: '/kun123?commentId=11&reportedUid=9',
    tab: 'comments',
    deepLink: true,
    targets: { ...NO_TARGET, commentId: 11 }
  },
  {
    form: '03-20~04-24 的评论举报消息',
    link: '/kun123?target=comment&commentId=11&reportedUid=9',
    tab: 'comments',
    deepLink: true,
    targets: { ...NO_TARGET, commentId: 11 }
  },
  {
    form: '03-20~04-24 的评价举报消息',
    link: '/kun123?target=rating&ratingId=5&reportedUid=9',
    tab: 'rating',
    deepLink: true,
    targets: { ...NO_TARGET, ratingId: 5 }
  }
]

describe('游戏页的深链形态', () => {
  it.each(PATCH_PAGE_FORMS)('$form: $link', (row) => {
    if (row.built !== undefined) {
      expect(row.built).toBe(row.link)
    }
    const { pathname, searchParams } = parse(row.link)
    expect(pathname).toBe('/kun123')
    expect(getSelectedTab(searchParams)).toBe(row.tab)
    expect(hasTabDeepLink(searchParams)).toBe(row.deepLink)
    expect(readPatchTabTargets(searchParams)).toEqual(row.targets)
  })
})

describe('资源详情页的深链形态', () => {
  it('资源评论链到资源详情页, 由详情页解析 ?commentId=', () => {
    const link = buildCommentLink('kun123', 11, 6)
    expect(link).toBe('/kun123/resource/6?commentId=11')

    const { pathname, searchParams } = parse(link)
    expect(pathname).toBe(buildResourceDetailPath('kun123', 6))
    expect(pathname).toBe('/kun123/resource/6')
    expect(parseDeepLinkId(searchParams.get('commentId'))).toBe(11)
  })

  it('删资源时的清理前缀与资源评论的链接同源', () => {
    const prefix = buildResourceCommentLinkPrefix('kun123', 6)
    expect(prefix).toBe('/kun123/resource/6?commentId=')
    expect(buildCommentLink('kun123', 11, 6).startsWith(prefix)).toBe(true)
    // 资源 6 的前缀不误删资源 60 下面评论的通知
    expect(buildCommentLink('kun123', 11, 60).startsWith(prefix)).toBe(false)
  })
})

describe('资源点赞通知的清理变体', () => {
  it('新形态在前, 加上带分区的存量形态', () => {
    expect(resourceLikeLinkVariants('kun123', 6)).toEqual([
      '/kun123?tab=resources&resourceId=6',
      '/kun123?tab=resources&resourceSection=galgame&resourceId=6',
      '/kun123?tab=resources&resourceSection=patch&resourceId=6'
    ])
  })

  it('存量形态的分区冻结, 不跟领域词表走', () => {
    expect(LEGACY_RESOURCE_LINK_SECTIONS).toEqual(['galgame', 'patch'])
  })

  it('覆盖存量行的那一种形态', () => {
    const stored = PATCH_PAGE_FORMS.find(
      (row) => row.built === undefined && row.tab === 'resources'
    )!
    expect(resourceLikeLinkVariants('kun123', 6)).toContain(stored.link)
  })
})

describe('解析器对取值的处理', () => {
  // 页签按原始串的真值选, 目标 id 只收正的安全整数: 两者不一致是现有语义, 照样钉住
  it.each(['0', 'abc', '1e400', '-1', '1.5'])(
    '?commentId=%s 落到讨论版但没有目标',
    (raw) => {
      const searchParams = new URLSearchParams({ commentId: raw })
      expect(getSelectedTab(searchParams)).toBe('comments')
      expect(readPatchTabTargets(searchParams).commentId).toBeNull()
    }
  )

  it('?commentId= 为空串不算深链', () => {
    const searchParams = new URLSearchParams('commentId=')
    expect(getSelectedTab(searchParams)).toBe('introduction')
    expect(hasTabDeepLink(searchParams)).toBe(false)
  })

  it('不认识的分区当作没有提示', () => {
    const { searchParams } = parse(
      '/kun123?tab=resources&resourceSection=bogus&resourceId=6'
    )
    expect(readPatchTabTargets(searchParams)).toEqual({
      ...NO_TARGET,
      resourceId: 6
    })
  })

  it('不认识的 ?tab= 回落简介', () => {
    expect(getSelectedTab(new URLSearchParams('tab=bogus'))).toBe(
      'introduction'
    )
  })

  it('多个目标同时出现时讨论版 > 评价 > 资源', () => {
    expect(getSelectedTab(new URLSearchParams('resourceId=6&ratingId=5'))).toBe(
      'rating'
    )
    expect(
      getSelectedTab(new URLSearchParams('resourceId=6&commentId=11'))
    ).toBe('comments')
  })
})

describe('resolveTargetSection', () => {
  const resources = [
    { id: 6, section: 'patch' },
    { id: 7, section: 'galgame' }
  ]

  it('资源在列表里时取它当前的分区, 不信链接里过时的分区', () => {
    expect(
      resolveTargetSection(resources, {
        resourceId: 6,
        resourceSection: 'galgame'
      })
    ).toBe('patch')
  })

  it('资源找不到 (已删除、不可见) 时退回分区提示', () => {
    expect(
      resolveTargetSection(resources, {
        resourceId: 99,
        resourceSection: 'galgame'
      })
    ).toBe('galgame')
    expect(
      resolveTargetSection(resources, {
        resourceId: null,
        resourceSection: 'patch'
      })
    ).toBe('patch')
  })

  it('两者都没有时为 null', () => {
    expect(
      resolveTargetSection(resources, {
        resourceId: null,
        resourceSection: null
      })
    ).toBeNull()
    expect(
      resolveTargetSection(resources, {
        resourceId: 99,
        resourceSection: null
      })
    ).toBeNull()
  })

  it('新形态不带提示时取资源当前的分区', () => {
    expect(
      resolveTargetSection(resources, {
        resourceId: 7,
        resourceSection: null
      })
    ).toBe('galgame')
  })

  it('不认识的分区提示不采信', () => {
    expect(
      resolveTargetSection(resources, {
        resourceId: 99,
        resourceSection: 'bogus'
      })
    ).toBeNull()
  })
})
