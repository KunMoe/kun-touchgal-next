import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { isFavoriteFolderVisibleTo } from '~/server/viewer/contentVisibility'
import { getFavoriteFolderGameSchema } from '~/validations/user'
import { GalgameCardSelectField, toGalgameCard } from '~/constants/api/select'
import { kunPageSlice } from '~/server/db/offsetPage'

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
  const folder = await prisma.user_game_favorite_folder.findUnique({
    where: { id: input.folderId }
  })
  if (!folder) {
    return '未找到该文件夹'
  }
  if (!isFavoriteFolderVisibleTo(folder, uid)) {
    return '您无权查看该私密文件夹'
  }

  const where = { folder_id: input.folderId }

  const [total, relations] = await Promise.all([
    prisma.user_game_favorite_folder_relation.count({ where }),
    prisma.user_game_favorite_folder_relation.findMany({
      where,
      include: {
        game: {
          select: GalgameCardSelectField
        }
      },
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'asc' }])
    })
  ])

  const games: GalgameCard[] = relations.map((relation) =>
    toGalgameCard(relation.game)
  )

  return { games, total }
}
