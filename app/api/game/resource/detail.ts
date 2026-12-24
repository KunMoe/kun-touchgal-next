import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import {
  KUN_EMPTY_SAFE_HTML,
  renderKunMarkdown
} from '~/server/render/renderKunMarkdown'
import {
  getResourceVisibilityWhere,
  type KunViewer
} from '~/server/viewer/contentVisibility'
import { toGalgameCard } from '~/constants/api/select'
import { toKunIsoDate } from '~/utils/isoDate'
import { resourceDetailInclude, toViewerResource } from './_dto'
import type { GameResource } from '~/types/api/game'
import type { KunSafeHtml } from '~/types/content'
import type { KunIsoDate } from '~/types/date'

export interface ResourceDetailOther {
  id: number
  name: string
  section: string
  created: KunIsoDate
  user: {
    name: string
    avatar: string
  }
}

export interface GameResourceDetail {
  // noteHtml 只在详情页渲染, 列表 / 创建 / 编辑的响应都不带
  resource: GameResource & { noteHtml: KunSafeHtml }
  gameName: string
  contentLimit: string
  galgame: GalgameCard
  otherResources: ResourceDetailOther[]
  isFollowingUploader: boolean
}

// 侧边栏「其他资源」的取数上限, 实际展示条数由客户端按主内容高度动态裁剪
const OTHER_RESOURCES_TAKE = 12

// 资源详情页专用: 单行查询不走共享缓存 (note 的 markdown 渲染自带内容级缓存),
// 可见性与列表一致——status 2/3 仅作者与有 content.viewPending 能力的角色可见, 1 前台不可见。
// 不存在与对该视角不可见都返回 null (两者不可区分), 文案与 404 由调用方决定
export const getGameResourceDetail = async (
  resourceId: number,
  viewer: KunViewer | null
): Promise<GameResourceDetail | null> => {
  const uid = viewer?.uid ?? 0

  const data = await prisma.orm.public.game_resource
    .where({ id: resourceId })
    .where(getResourceVisibilityWhere(viewer))
    .with(resourceDetailInclude(uid))
    .first()
  if (!data) {
    return null
  }

  // 其他资源与本资源同 game 同 section, 可见性口径与本资源一致
  const [noteRender, others, followRelation] = await Promise.all([
    data.note ? renderKunMarkdown('note', data.note) : null,
    prisma.orm.public.game_resource
      .where({ game_id: data.game_id, section: data.section })
      .where((resource) => resource.id.neq(data.id))
      .where(getResourceVisibilityWhere(viewer))
      .select('id', 'name', 'section', 'created')
      .include('user', (user) => kunRequired(user.select('name', 'avatar')))
      .orderBy((resource) => resource.created.desc())
      .limit(OTHER_RESOURCES_TAKE)
      .all(),
    uid && uid !== data.user_id
      ? prisma.orm.public.user_follow_relation
          .where({ follower_id: uid, following_id: data.user_id })
          .select('id')
          .first()
      : null
  ])
  const gal = data.game
  const galgame = toGalgameCard(gal)

  return {
    resource: {
      ...toViewerResource(data),
      noteHtml: noteRender?.html ?? KUN_EMPTY_SAFE_HTML
    },
    gameName: gal.name,
    contentLimit: gal.content_limit,
    galgame,
    otherResources: others.map((item) => ({
      id: item.id,
      name: item.name,
      section: item.section,
      created: toKunIsoDate(item.created),
      user: item.user
    })),
    isFollowingUploader: Boolean(followRelation)
  }
}
