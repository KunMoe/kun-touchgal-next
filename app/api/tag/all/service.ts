import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getTagSchema } from '~/validations/tag'
import {
  getTagListCacheKey,
  isSharedTagListQuery,
  tagListCache
} from '~/server/tag/cache'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toTermItem } from '~/server/term/item'
import type { GameVisibility } from '~/server/viewer/gameVisibility'

export const getTag = async (
  input: z.infer<typeof getTagSchema>,
  visibility: GameVisibility
) => {
  const { blockedTagIds } = visibility

  const load = async () => {
    // 没有屏蔽任何标签时条件恒真
    const matched = prisma.orm.public.game_tag.where((tag) =>
      tag.id.notIn([...blockedTagIds])
    )

    const [data, total] = await Promise.all([
      matched
        .select('id', 'name', 'count', 'alias')
        .with(kunPageSlice(input, [{ count: 'desc' }, { id: 'desc' }]))
        .all(),
      kunCount(matched)
    ])

    return { tags: data.map(toTermItem), total }
  }

  // 带屏蔽标签的视角不参与共享缓存: 屏蔽标签因人而异 (取自会话里的 blocked_tag_ids), 进了键就是
  // 每种屏蔽组合各铸一个键; 界面不会发的页码与每页条数也不进 (键的数量不能由请求决定)
  if (blockedTagIds.length > 0 || !isSharedTagListQuery(input)) {
    return tagListCache.bypass(load)
  }
  return tagListCache.getOrLoad(getTagListCacheKey(input), load)
}
