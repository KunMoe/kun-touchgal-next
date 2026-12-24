import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunCount } from '~/server/db/rows'
import { getUserProfileSchema } from '~/validations/user'
import { getFavoriteFolderVisibilityWhere } from '~/server/viewer/contentVisibility'
import { toKunIsoDate } from '~/utils/isoDate'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import type { UserInfo } from '~/types/api/user'

export const getUserProfile = async (
  input: z.infer<typeof getUserProfileSchema>,
  viewer: KunViewer | null
) => {
  const currentUserUid = viewer?.uid ?? 0
  const isSelf = currentUserUid === input.id
  const [data, userFavoriteGameCount, followRelation] = await Promise.all([
    prisma.orm.public.user
      .where({ id: input.id })
      .select(
        'id',
        'name',
        'avatar',
        'bio',
        'role',
        'status',
        'register_time',
        'moemoepoint',
        // 邮箱只回给本人: 他人视角不读这一列 (隐藏列, prisma/columnPolicy.ts)。结果类型里 email
        // 恒在, 他人视角运行时却是 undefined, 由下面的 isSelf 三元式兜住
        ...(isSelf ? (['email'] as const) : [])
      )
      .include('game_resource', (resource) => resource.count())
      .include('game', (game) => game.count())
      .include('game_comment', (comment) => comment.count())
      .include('game_rating', (rating) => rating.count())
      .include('followed_by', (follow) => follow.count())
      .include('follows', (follow) => follow.count())
      .first(),
    // 他人只数公开收藏夹里的收藏 (X15-01)
    kunCount(
      prisma.orm.public.user_game_favorite_folder_relation.where((favorite) =>
        favorite.folder.some(
          getFavoriteFolderVisibilityWhere(input.id, currentUserUid)
        )
      )
    ),
    currentUserUid && !isSelf
      ? prisma.orm.public.user_follow_relation
          .where({ follower_id: currentUserUid, following_id: input.id })
          .select('id')
          .first()
      : null
  ])
  if (!data) {
    return '未找到用户'
  }

  const user: UserInfo = {
    id: data.id,
    requestUserUid: currentUserUid,
    name: data.name,
    email: isSelf ? data.email : '',
    avatar: data.avatar,
    bio: data.bio,
    role: data.role,
    status: data.status,
    registerTime: toKunIsoDate(data.register_time),
    moemoepoint: data.moemoepoint,
    follower: data.followed_by,
    following: data.follows,
    isFollow: Boolean(followRelation),
    _count: {
      game_resource: data.game_resource,
      game: data.game,
      game_comment: data.game_comment,
      game_rating: data.game_rating,
      game_favorite: userFavoriteGameCount
    }
  }

  return user
}
