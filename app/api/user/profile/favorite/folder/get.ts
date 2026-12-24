import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getFavoriteFolderVisibilityWhere } from '~/server/viewer/contentVisibility'
import {
  kunOrder,
  kunPageSlice,
  type KunTotalOrderBy
} from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import type { UserFavoriteGameFolder } from '~/types/api/user'
import type { getFavoriteFoldersSchema } from '~/validations/user'

export const getFolders = async (
  input: z.infer<typeof getFavoriteFoldersSchema>,
  pageUid: number,
  currentUserUid: number
) => {
  const matched = prisma.orm.public.user_game_favorite_folder.where(
    getFavoriteFolderVisibilityWhere(pageUid, currentUserUid)
  )

  const { page, limit } = input
  const paginated = page != null && limit != null
  // 不分页 (个人主页的收藏页取整份) 与分页同一个顺序
  const orderBy: KunTotalOrderBy<{ created: 'desc' }> = [
    { created: 'desc' },
    { id: 'desc' }
  ]

  const [folders, total] = await Promise.all([
    matched
      // 收藏夹里的作品数, 与「当前这部作品在不在里面」一次取齐
      .include('game', (favorite) =>
        favorite.combine({
          total: favorite.count(),
          current: favorite.where({ game_id: input.gameId ?? 0 }).select('id')
        })
      )
      .with(
        paginated ? kunPageSlice({ page, limit }, orderBy) : kunOrder(orderBy)
      )
      .all(),
    paginated ? kunCount(matched) : Promise.resolve(0)
  ])

  const response: UserFavoriteGameFolder[] = folders.map((f) => ({
    name: f.name,
    id: f.id,
    description: f.description,
    is_public: f.is_public,
    isAdd: f.game.current.length > 0,
    _count: { game: f.game.total }
  }))

  return { folders: response, total }
}
