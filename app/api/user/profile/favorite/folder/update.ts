import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunViolationOf } from '~/server/db/violations'
import { updateFavoriteFolderSchema } from '~/validations/user'
import type { UserFavoriteGameFolder } from '~/types/api/user'

export const updateFolder = async (
  input: z.infer<typeof updateFavoriteFolderSchema>,
  uid: number
) => {
  try {
    const count = await prisma.orm.public.user_game_favorite_folder
      .where({ id: input.folderId, user_id: uid })
      .updateAndCount({
        name: input.name,
        description: input.description,
        is_public: input.isPublic
      })
    if (count === 0) {
      return '未找到该收藏夹或没有权限更新'
    }
  } catch (error) {
    if (kunViolationOf(error) === 'unique') {
      return '您已有同名的收藏夹, 请更换名称'
    }
    throw error
  }

  const folder = await prisma.orm.public.user_game_favorite_folder
    .where({ id: input.folderId })
    .include('game', (favorite) => favorite.count())
    .first()
  if (!folder) {
    return '未找到该收藏夹'
  }

  const response: UserFavoriteGameFolder = {
    name: folder.name,
    id: folder.id,
    description: folder.description,
    is_public: folder.is_public,
    isAdd: false,
    _count: { game: folder.game }
  }

  return response
}
