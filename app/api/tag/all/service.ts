import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getTagSchema } from '~/validations/tag'
import {
  getTagListCacheKey,
  isSharedTagListQuery,
  tagListCache
} from '~/server/tag/cache'
import { kunPageSlice } from '~/server/db/offsetPage'
import type { PatchVisibility } from '~/server/viewer/patchVisibility'

export const getTag = async (
  input: z.infer<typeof getTagSchema>,
  visibility: PatchVisibility
) => {
  const { blockedTagIds } = visibility

  const load = async () => {
    const where = blockedTagIds.length
      ? { id: { notIn: [...blockedTagIds] } }
      : undefined

    const [data, total] = await Promise.all([
      prisma.patch_tag.findMany({
        where,
        ...kunPageSlice(input, [{ count: 'desc' }, { id: 'desc' }]),
        select: {
          id: true,
          name: true,
          count: true,
          alias: true
        }
      }),
      prisma.patch_tag.count({ where })
    ])

    return { tags: data, total }
  }

  // 带屏蔽标签的视角不参与共享缓存: 屏蔽标签取自客户端的镜像 cookie, 进了键就由客户端决定键的数量;
  // 界面不会发的页码与每页条数同理
  if (blockedTagIds.length > 0 || !isSharedTagListQuery(input)) {
    return tagListCache.bypass(load)
  }
  return tagListCache.getOrLoad(getTagListCacheKey(input), load)
}
