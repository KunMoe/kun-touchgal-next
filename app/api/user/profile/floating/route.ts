import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { userUidSchema } from '~/validations/user'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import type { FloatingCardUser } from '~/types/api/user'

const getUserFloatingProfile = async (
  input: z.infer<typeof userUidSchema>,
  viewer: KunViewer | null
) => {
  const currentUserUid = viewer?.uid ?? 0
  const [data, followRelation] = await Promise.all([
    prisma.orm.public.user
      .where({ id: input.uid })
      .select('id', 'name', 'avatar', 'bio', 'moemoepoint', 'role')
      .include('followed_by', (follow) => follow.count())
      .include('game', (game) => game.count())
      .include('game_resource', (resource) => resource.count())
      .first(),
    currentUserUid && currentUserUid !== input.uid
      ? prisma.orm.public.user_follow_relation
          .where({ follower_id: currentUserUid, following_id: input.uid })
          .select('id')
          .first()
      : null
  ])
  if (!data) {
    return '未找到用户'
  }

  const user: FloatingCardUser = {
    id: data.id,
    name: data.name,
    avatar: data.avatar,
    bio: data.bio,
    moemoepoint: data.moemoepoint,
    role: data.role,
    isFollow: Boolean(followRelation),
    _count: {
      follower: data.followed_by,
      game: data.game,
      game_resource: data.game_resource
    }
  }

  return user
}

export const GET = kunRoute.get({
  auth: 'optional',
  input: userUidSchema,
  handler: async ({ input, actor: payload }) =>
    getUserFloatingProfile(input, payload)
})
