import * as z from 'zod'
import { and } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma/index'
import { INT4_MAX } from '~/constants/db-limits'
import { adminUserPaginationSchema } from '~/validations/admin'
import { containsPattern } from '~/server/db/likePattern'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'
import type { AdminUser } from '~/types/api/admin'

export const getUserInfo = async (
  input: z.infer<typeof adminUserPaginationSchema>
) => {
  const { search, searchType } = input
  const normalizedSearch = search?.trim()

  const matched = prisma.orm.public.user.where((user) => {
    if (!normalizedSearch) {
      return and()
    }

    if (searchType === 'email') {
      return user.email.ilike(containsPattern(normalizedSearch))
    }

    if (searchType === 'id') {
      if (!/^\d+$/.test(normalizedSearch)) {
        return user.id.eq(0)
      }

      // 超出 int4 的值发给库会被拒 (22003, 冒泡成 500), 它也不可能是任何人的 id
      const id = Number.parseInt(normalizedSearch, 10)
      return user.id.eq(id <= INT4_MAX ? id : 0)
    }

    return user.name.ilike(containsPattern(normalizedSearch))
  })

  const [data, total] = await Promise.all([
    matched
      // 后台用户列表展示邮箱: 隐藏列, 逐列点名才读得到 (prisma/columnPolicy.ts)
      .select(
        'id',
        'name',
        'email',
        'enable_2fa',
        'bio',
        'avatar',
        'role',
        'created',
        'status',
        'daily_image_count',
        'moemoepoint'
      )
      .include('game_resource', (resource) => resource.count())
      .include('game', (game) => game.count())
      // 没有搜索时只按主键排: created 没有索引, 按它排每页都要顺扫并排序整张 user; id 自增, 与
      // created 同序。带搜索的不跟着改: 命中不到一页时, 按主键走的通用计划会倒扫整张表, 比顺扫慢
      .with(
        normalizedSearch
          ? kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
          : kunPageSlice(input, [{ id: 'desc' }])
      )
      .all(),
    kunCount(matched)
  ])

  const users: AdminUser[] = data.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    enable2FA: user.enable_2fa,
    bio: user.bio,
    avatar: user.avatar,
    role: user.role,
    created: toKunIsoDate(user.created),
    status: user.status,
    dailyImageCount: user.daily_image_count,
    moemoepoint: user.moemoepoint,
    _count: { game_resource: user.game_resource, game: user.game }
  }))

  return { users, total }
}
