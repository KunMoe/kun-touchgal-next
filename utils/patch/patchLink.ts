import { SUPPORTED_RESOURCE_SECTION } from '~/constants/resource'

// Galgame 深链 (/[id] 的页签与资源详情页) 的唯一定义: 构造器、解析器与消费契约 (T55)。
// 纯模块: 不导入 React、next/navigation 或服务端模块, 客户端、服务端与 node 下的 vitest 都能导入
// (页签面板不订阅 URL, 深链目标由 components/patch/header/Tabs.tsx 解析后经 props 传入)。
//
// 写进 user_message.link 的链接是被持久化的接口: 它同时是跳转地址、createDedupMessage 的去重键,
// 也是取消点赞 / 删除内容时 deleteMany 的清理键, 落库之后不随代码升级。所以:
// - 持久化链接只带不可变的标识 (uniqueId、commentId、ratingId、resourceId、folderId)。资源的分区
//   可以编辑, 不进新链接 (构造器的形参里就没有它); 只有资源随后会被删掉的 buildResourceSectionLink
//   带分区, 那时它是唯一的线索
// - 构造器的输出逐字节固定: 用模板字面量拼, 不用 URLSearchParams。改参数名、页签名或参数顺序,
//   存量站内信会静默落空, 清理键也会静默失配。__tests__/patchLink.test.ts 的金样表断言完整字符串
// - 存量行永远带着当时的分区, 解析器永久接受 resourceSection, 但只当提示: 资源还在列表里时以它
//   当前的分区为准 (resolveTargetSection)。LEGACY_RESOURCE_LINK_SECTIONS 与解析器的兼容分支不能删
// 模块外不手拼这些参数 (lint 的 kun/inv-link-01)

// ---- 构造器 ----

export const buildResourceDetailPath = (
  uniqueId: string,
  resourceId: number
): `/${string}` => `/${uniqueId}/resource/${resourceId}`

// 资源评论指向资源详情页, 游戏评论指向讨论版。输出同时是删除评论 / 取消点赞时
// user_message.deleteMany 精确匹配的清理键
export const buildCommentLink = (
  uniqueId: string,
  commentId: number,
  resourceId: number | null
) =>
  resourceId
    ? `${buildResourceDetailPath(uniqueId, resourceId)}?commentId=${commentId}`
    : `/${uniqueId}?tab=comments&commentId=${commentId}`

// 删资源时按这个前缀清掉它下面评论的站内信 (评论、点赞、提及), 与 buildCommentLink 同源
export const buildResourceCommentLinkPrefix = (
  uniqueId: string,
  resourceId: number
) => `${buildResourceDetailPath(uniqueId, resourceId)}?commentId=`

export const buildRatingLink = (uniqueId: string, ratingId: number) =>
  `/${uniqueId}?tab=rating&ratingId=${ratingId}`

export const buildResourceLink = (uniqueId: string, resourceId: number) =>
  `/${uniqueId}?tab=resources&resourceId=${resourceId}`

// 只给「资源随后会被删掉」的拒绝通知用
export const buildResourceSectionLink = (uniqueId: string, section: string) =>
  `/${uniqueId}?tab=resources&resourceSection=${section}`

// folderId 是刻意编入的去重 / 清理键 (收进不同的收藏夹各是一条通知), /[id] 不读它
export const buildFavoriteNotificationLink = (
  uniqueId: string,
  folderId: number
) => `/${uniqueId}?folderId=${folderId}`

// 存量资源链接里出现过的分区, 冻结。与领域词表 SUPPORTED_RESOURCE_SECTION 分开: 词表将来改名
// 或增删, 不能影响认出旧行
export const LEGACY_RESOURCE_LINK_SECTIONS = ['galgame', 'patch'] as const

// 取消资源点赞时认出这条赞的通知: 新形态, 加上带分区的存量形态 (分区可能在点赞之后被改过)
export const resourceLikeLinkVariants = (
  uniqueId: string,
  resourceId: number
) => [
  buildResourceLink(uniqueId, resourceId),
  ...LEGACY_RESOURCE_LINK_SECTIONS.map(
    (section) =>
      `/${uniqueId}?tab=resources&resourceSection=${section}&resourceId=${resourceId}`
  )
]

// ---- 解析器 ----

export type PatchTabKey = 'introduction' | 'resources' | 'comments' | 'rating'

interface SearchParamsGetter {
  get: (key: string) => string | null
}

export const isPatchTabKey = (value: string | null): value is PatchTabKey => {
  return (
    value === 'introduction' ||
    value === 'resources' ||
    value === 'comments' ||
    value === 'rating'
  )
}

// 目标 id 的原始串非空就选它所在的页签, 不先校验取值 (?commentId=abc 也落到讨论版)
export const getSelectedTab = (
  searchParams: SearchParamsGetter
): PatchTabKey => {
  const targetTab = searchParams.get('tab')

  if (targetTab === 'comments' || searchParams.get('commentId')) {
    return 'comments'
  }

  if (targetTab === 'rating' || searchParams.get('ratingId')) {
    return 'rating'
  }

  if (targetTab === 'resources' || searchParams.get('resourceId')) {
    return 'resources'
  }

  return isPatchTabKey(targetTab) ? targetTab : 'introduction'
}

export const hasTabDeepLink = (searchParams: SearchParamsGetter) => {
  return Boolean(
    searchParams.get('tab') ||
    searchParams.get('commentId') ||
    searchParams.get('ratingId') ||
    searchParams.get('resourceId')
  )
}

// 深链 ?commentId= / ?ratingId= / ?resourceId= 的取值: 只接受正的安全整数
export const parseDeepLinkId = (raw: string | null) => {
  if (!raw) {
    return null
  }

  const parsed = Number(raw)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

export interface PatchTabTargets {
  commentId: number | null
  ratingId: number | null
  resourceId: number | null
  // 只是提示, 见 resolveTargetSection
  resourceSection: string | null
}

const isSupportedSection = (section: string | null): section is string =>
  !!section && SUPPORTED_RESOURCE_SECTION.includes(section)

export const readPatchTabTargets = (
  searchParams: SearchParamsGetter
): PatchTabTargets => {
  const section = searchParams.get('resourceSection')

  return {
    commentId: parseDeepLinkId(searchParams.get('commentId')),
    ratingId: parseDeepLinkId(searchParams.get('ratingId')),
    resourceId: parseDeepLinkId(searchParams.get('resourceId')),
    resourceSection: isSupportedSection(section) ? section : null
  }
}

// ---- 消费契约 ----

// 资源深链落到哪个分区: 目标资源在已加载的列表里时取它当前的分区 (链接里的分区可能已经过时);
// 找不到 (已删除、不可见) 时退回链接带的分区提示; 两者都没有则为 null
export const resolveTargetSection = (
  resources: readonly { id: number; section: string }[],
  target: Pick<PatchTabTargets, 'resourceId' | 'resourceSection'>
): string | null => {
  if (target.resourceId !== null) {
    const found = resources.find(
      (resource) => resource.id === target.resourceId
    )
    if (found) {
      return found.section
    }
  }
  return isSupportedSection(target.resourceSection)
    ? target.resourceSection
    : null
}
