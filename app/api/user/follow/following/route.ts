import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { getUserFollowStatusSchema } from '~/validations/user'
import type { UserFollow } from '~/types/api/user'

const getUserFollowing = async (
  input: z.infer<typeof getUserFollowStatusSchema>,
  currentUserUid: number | undefined
) => {
  const { uid } = input

  const [data, total] = await Promise.all([
    prisma.orm.public.user_follow_relation
      .where({ follower_id: uid })
      .select('id')
      .include('following', (user) =>
        kunRequired(
          user
            .select('id', 'name', 'avatar', 'bio')
            .include('followed_by', (follow) => follow.count())
            .include('follows', (follow) => follow.count())
        )
      )
      .with(kunPageSlice(input, [{ id: 'asc' }]))
      .all(),
    kunCount(prisma.orm.public.user_follow_relation.where({ follower_id: uid }))
  ])

  const followingIds = data.map((relation) => relation.following.id)
  const followedIds =
    currentUserUid && followingIds.length
      ? new Set(
          (
            await prisma.orm.public.user_follow_relation
              .where({ follower_id: currentUserUid })
              .where((follow) => follow.following_id.in(followingIds))
              .select('following_id')
              .all()
          ).map((relation) => relation.following_id)
        )
      : new Set<number>()

  const followings: UserFollow[] = data.map((relation) => ({
    id: relation.following.id,
    name: relation.following.name,
    avatar: relation.following.avatar,
    bio: relation.following.bio,
    follower: relation.following.followed_by,
    following: relation.following.follows,
    isFollow: followedIds.has(relation.following.id)
  }))

  return { followings, total }
}

// 关注关系图与个人主页同样只给登录用户看 (X02-02 站长裁定); 游客按 uid 遍历就能导出全站的关注关系
export const GET = kunRoute.get({
  auth: 'user',
  input: getUserFollowStatusSchema,
  handler: async ({ input, actor }) => getUserFollowing(input, actor.uid)
})
