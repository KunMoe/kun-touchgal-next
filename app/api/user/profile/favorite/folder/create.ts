import * as z from 'zod'
import { kunCount } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { lockAdvisory } from '~/server/db/locks'
import { createFavoriteFolderSchema } from '~/validations/user'
import { USER_FAVORITE_GAME_FOLDER_LIMIT } from '~/config/user'
import type { UserFavoriteGameFolder } from '~/types/api/user'

export const createFolder = async (
  input: z.infer<typeof createFavoriteFolderSchema>,
  uid: number
) =>
  kunTx(
    'favorite.folder.create',
    async ({ tx, fail }) => {
      // 按 uid 串行新建收藏夹 (LOCK_PROTOCOL 规则 A), 让数量上限在并发下成立
      await lockAdvisory(tx, 'favoriteFolderCreate', uid)

      const folderCount = await kunCount(
        tx.orm.public.user_game_favorite_folder.where({ user_id: uid })
      )
      if (folderCount >= USER_FAVORITE_GAME_FOLDER_LIMIT) {
        fail(`您最多创建 ${USER_FAVORITE_GAME_FOLDER_LIMIT} 个收藏文件夹`)
      }

      const folder = await tx.orm.public.user_game_favorite_folder
        .include('game', (favorite) => favorite.count())
        .create({
          name: input.name,
          description: input.description,
          is_public: input.isPublic,
          user_id: uid
        })

      const response: UserFavoriteGameFolder = {
        name: folder.name,
        id: folder.id,
        description: folder.description,
        is_public: folder.is_public,
        isAdd: false,
        _count: { game: folder.game }
      }

      return response
    },
    {
      // 该表唯一约束只有 [user_id, name], 命中必为同名, 无需区分约束名
      violations: {
        unique: '您已有同名的收藏夹, 请更换名称'
      }
    }
  )
