import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getFavoriteFolderVisibilityWhere } from '~/server/viewer/contentVisibility'
import { kunPageSlice, type KunTotalOrderBy } from '~/server/db/offsetPage'
import type { UserFavoritePatchFolder } from '~/types/api/user'
import type { getFavoriteFoldersSchema } from '~/validations/user'

export const getFolders = async (
  input: z.infer<typeof getFavoriteFoldersSchema>,
  pageUid: number,
  currentUserUid: number
) => {
  const where = getFavoriteFolderVisibilityWhere(pageUid, currentUserUid)

  const { page, limit } = input
  const paginated = page != null && limit != null
  // 不分页 (个人主页的收藏页取整份) 与分页同一个顺序
  const orderBy: KunTotalOrderBy<{ created: 'desc' }> = [
    { created: 'desc' },
    { id: 'desc' }
  ]

  const [folders, total] = await Promise.all([
    prisma.user_patch_favorite_folder.findMany({
      where,
      include: {
        patch: {
          where: {
            patch_id: input.patchId ?? 0
          }
        },
        // 关系 _count 会被 Prisma 编译成子表整表 GROUP BY, 外层 user_id 下推不进去
        // (C16, 每次 ~95ms); 这个对返回行恒真的过滤会编进聚合子查询, 让它走索引
        _count: {
          select: { patch: { where: { folder: { user_id: pageUid } } } }
        }
      },
      ...(paginated ? kunPageSlice({ page, limit }, orderBy) : { orderBy })
    }),
    paginated
      ? prisma.user_patch_favorite_folder.count({ where })
      : Promise.resolve(0)
  ])

  const response: UserFavoritePatchFolder[] = folders.map((f) => ({
    name: f.name,
    id: f.id,
    description: f.description,
    is_public: f.is_public,
    isAdd: f.patch.length > 0,
    _count: f._count
  }))

  return { folders: response, total }
}
