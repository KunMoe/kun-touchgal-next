import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { getUserFollowStatusSchema } from '~/validations/user'
import type { UserFollow } from '~/types/api/user'

const getUserFollower = async (
  input: z.infer<typeof getUserFollowStatusSchema>,
  currentUserUid: number | undefined
) => {
  const { uid } = input

  const [data, total] = await Promise.all([
    prisma.orm.public.user_follow_relation
      .where({ following_id: uid })
      .select('id')
      .include('follower', (user) =>
        kunRequired(
          user
            .select('id', 'name', 'avatar', 'bio')
            .include('followed_by', (follow) => follow.count())
            .include('follows', (follow) => follow.count())
        )
      )
      .with(kunPageSlice(input, [{ id: 'asc' }]))
      .all(),
    kunCount(
      prisma.orm.public.user_follow_relation.where({ following_id: uid })
    )
  ])

  const followerIds = data.map((relation) => relation.follower.id)
  const followedIds =
    currentUserUid && followerIds.length
      ? new Set(
          (
            await prisma.orm.public.user_follow_relation
              .where({ follower_id: currentUserUid })
              .where((follow) => follow.following_id.in(followerIds))
              .select('following_id')
              .all()
          ).map((relation) => relation.following_id)
        )
      : new Set<number>()

  const followers: UserFollow[] = data.map((relation) => ({
    id: relation.follower.id,
    name: relation.follower.name,
    avatar: relation.follower.avatar,
    bio: relation.follower.bio,
    follower: relation.follower.followed_by,
    following: relation.follower.follows,
    isFollow: followedIds.has(relation.follower.id)
  }))

  return { followers, total }
}

// 关注关系图与个人主页同样只给登录用户看 (X02-02 站长裁定); 游客按 uid 遍历就能导出全站的关注关系
export const GET = kunRoute.get({
  auth: 'user',
  input: getUserFollowStatusSchema,
  handler: async ({ input, actor }) => getUserFollower(input, actor.uid)
})
