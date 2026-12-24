import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { userUidSchema } from '~/validations/user'

const unfollowUser = async (uid: number, currentUserUid: number) => {
  if (uid === currentUserUid) {
    return '您不能取消关注自己'
  }

  // 按条件删除, 幂等: 关系已在别处被取消时删 0 行, 不抛错
  await prisma.orm.public.user_follow_relation
    .where({ follower_id: currentUserUid, following_id: uid })
    .deleteAndCount()

  return {}
}

export const POST = kunRoute.post({
  auth: 'user',
  input: userUidSchema,
  handler: async ({ input, actor: payload }) =>
    unfollowUser(input.uid, payload?.uid)
})
