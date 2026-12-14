import * as z from 'zod'
import { kunTx } from '~/server/db/tx'
import { lockAdvisory } from '~/server/db/locks'
import { createFavoriteFolderSchema } from '~/validations/user'
import { USER_FAVORITE_PATCH_FOLDER_LIMIT } from '~/config/user'
import type { UserFavoritePatchFolder } from '~/types/api/user'

export const createFolder = async (
  input: z.infer<typeof createFavoriteFolderSchema>,
  uid: number
) =>
  kunTx(
    'favorite.folder.create',
    async ({ tx, fail }) => {
      // 按 uid 串行新建收藏夹 (LOCK_PROTOCOL 规则 A), 让数量上限在并发下成立
      await lockAdvisory(tx, 'favoriteFolderCreate', uid)

      const folderCount = await tx.user_patch_favorite_folder.count({
        where: { user_id: uid }
      })
      if (folderCount >= USER_FAVORITE_PATCH_FOLDER_LIMIT) {
        fail(`您最多创建 ${USER_FAVORITE_PATCH_FOLDER_LIMIT} 个收藏文件夹`)
      }

      const folder = await tx.user_patch_favorite_folder.create({
        data: {
          name: input.name,
          description: input.description,
          is_public: input.isPublic,
          user_id: uid
        },
        include: {
          _count: {
            select: { patch: true }
          }
        }
      })

      const response: UserFavoritePatchFolder = {
        name: folder.name,
        id: folder.id,
        description: folder.description,
        is_public: folder.is_public,
        isAdd: false,
        _count: folder._count
      }

      return response
    },
    {
      // 该表唯一约束只有 [user_id, name], P2002 必为同名, 无需读 meta 区分字段
      violations: {
        P2002: '您已有同名的收藏夹, 请更换名称'
      }
    }
  )
