import {
  buildCommentLink,
  buildRatingLink,
  buildResourceDetailPath
} from '~/utils/game/gameLink'
import { contentPhase } from '~/constants/contentStatus'
import type { ContentKind } from '~/constants/contentStatus'
import type {
  AdminComment,
  AdminRating,
  AdminResource
} from '~/types/api/admin'

// 后台的评论、评价、资源列表与资源初审卡片指向前台那一条内容的链接。隐藏的内容前台谁都看不到
// (管理员也一样), 深链会落空, 资源详情页还会 404; 待审的管理员看得到, 照常直达
const isHidden = (kind: ContentKind, status: number) =>
  contentPhase(kind, status) === 'hidden'

// 评论区随所属资源关闭: 资源隐藏了, 它下面的评论也打不开
export const buildAdminCommentLink = ({
  id,
  uniqueId,
  status,
  resource
}: Pick<AdminComment, 'id' | 'uniqueId' | 'status' | 'resource'>) =>
  isHidden('comment', status) ||
  (resource && isHidden('resource', resource.status))
    ? `/${uniqueId}`
    : buildCommentLink(uniqueId, id, resource?.id ?? null)

export const buildAdminRatingLink = ({
  id,
  uniqueId,
  status
}: Pick<AdminRating, 'id' | 'uniqueId' | 'status'>) =>
  isHidden('rating', status) ? `/${uniqueId}` : buildRatingLink(uniqueId, id)

// 隐藏的资源没有可去的地方, 返回 null: 列表里另有所属游戏的链接
export const buildAdminResourceLink = ({
  id,
  uniqueId,
  status
}: Pick<AdminResource, 'id' | 'uniqueId' | 'status'>) =>
  isHidden('resource', status) ? null : buildResourceDetailPath(uniqueId, id)
