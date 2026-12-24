import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { isFavoriteFolderVisibleTo } from '~/server/viewer/contentVisibility'
import { getFavoriteFolderGameSchema } from '~/validations/user'
import { GalgameCardSelectField, toGalgameCard } from '~/constants/api/select'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'

// 公开收藏夹的内容与个人主页同样只给登录用户看 (9-03 发现 2 站长裁定)
export const GET = kunRoute.get({
  auth: 'user',
  input: getFavoriteFolderGameSchema,
  handler: async ({ input, actor }) => getGameByFolder(input, actor.uid)
})

const getGameByFolder = async (
  input: z.infer<typeof getFavoriteFolderGameSchema>,
  uid: number
) => {
  const folder = await prisma.orm.public.user_game_favorite_folder
    .where({ id: input.folderId })
    .first()
  if (!folder) {
    return '未找到该文件夹'
  }
  if (!isFavoriteFolderVisibleTo(folder, uid)) {
    return '您无权查看该私密文件夹'
  }

  const where = { folder_id: input.folderId }

  const [total, relations] = await Promise.all([
    kunCount(prisma.orm.public.user_game_favorite_folder_relation.where(where)),
    prisma.orm.public.user_game_favorite_folder_relation
      .where(where)
      .include('game', (game) => kunRequired(game.with(GalgameCardSelectField)))
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'asc' }]))
      .all()
  ])

  const games: GalgameCard[] = relations.map((relation) =>
    toGalgameCard(relation.game)
  )

  return { games, total }
}
