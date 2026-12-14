import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { INT4_MAX } from '~/constants/db-limits'
import { adminUserPaginationSchema } from '~/validations/admin'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import type { AdminUser } from '~/types/api/admin'

export const getUserInfo = async (
  input: z.infer<typeof adminUserPaginationSchema>
) => {
  const { search, searchType } = input
  const normalizedSearch = search?.trim()

  const where = (() => {
    if (!normalizedSearch) {
      return {}
    }

    if (searchType === 'email') {
      return {
        email: {
          contains: normalizedSearch,
          mode: 'insensitive' as const
        }
      }
    }

    if (searchType === 'id') {
      if (!/^\d+$/.test(normalizedSearch)) {
        return { id: 0 }
      }

      // 超出 int4 的值发给库会被拒 (P2020, 冒泡成 500), 它也不可能是任何人的 id
      const id = Number.parseInt(normalizedSearch, 10)
      return { id: id <= INT4_MAX ? id : 0 }
    }

    return {
      name: {
        contains: normalizedSearch,
        mode: 'insensitive' as const
      }
    }
  })()

  const [data, total] = await Promise.all([
    prisma.user.findMany({
      where,
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]),
      // 后台用户列表展示邮箱: 显式取回全局 omit 隐藏的列 (prisma/columnPolicy.ts)
      omit: { email: false },
      include: {
        _count: {
          select: {
            patch_resource: true,
            patch: true
          }
        }
      }
    }),
    prisma.user.count({ where })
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
    _count: user._count
  }))

  return { users, total }
}
