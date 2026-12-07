import { describe, expect, it } from 'vitest'
import { buildGalgameOrderBy } from '~/server/galgame/galgameQuery'
import {
  kunOffsetSlice,
  kunPageSlice,
  type KunPageInput
} from '~/server/db/offsetPage'
import type { KunDb } from '~/prisma/createClient'
import type { Prisma } from '~/prisma/generated/prisma/client'

describe('kunPageSlice / kunOffsetSlice', () => {
  it('页码换算成 skip, 每页数量原样作 take', () => {
    expect(kunPageSlice({ page: 1, limit: 30 }, [{ id: 'desc' }])).toEqual({
      orderBy: [{ id: 'desc' }],
      skip: 0,
      take: 30
    })
    expect(
      kunPageSlice({ page: 4, limit: 25 }, [
        { created: 'desc' },
        { id: 'desc' }
      ])
    ).toEqual({
      orderBy: [{ created: 'desc' }, { id: 'desc' }],
      skip: 75,
      take: 25
    })
  })

  it('kunOffsetSlice 直接收偏移量', () => {
    expect(kunOffsetSlice(7, 1, [{ id: 'asc' }])).toEqual({
      orderBy: [{ id: 'asc' }],
      skip: 7,
      take: 1
    })
  })

  // 展开进 findMany 的参数时不能带出别的键: 调用点的 where / select / include 不会被它盖掉
  it('返回值只有 orderBy / skip / take 三个键, orderBy 就是传入的那个数组', () => {
    const orderBy: [{ created: 'desc' }, { id: 'desc' }] = [
      { created: 'desc' },
      { id: 'desc' }
    ]
    const slice = kunPageSlice({ page: 2, limit: 10 }, orderBy)

    expect(Object.keys(slice).sort()).toEqual(['orderBy', 'skip', 'take'])
    expect(slice.orderBy).toBe(orderBy)
  })

  // 输入对象上多出来的字段 (筛选项、搜索词) 不会漏进 findMany 的参数
  it('只读输入的 page 与 limit', () => {
    const input = { page: 3, limit: 5, search: 'x', sortField: 'created' }

    expect(kunPageSlice(input, [{ id: 'desc' }])).toEqual({
      orderBy: [{ id: 'desc' }],
      skip: 10,
      take: 5
    })
  })
})

// 不执行, 只交给 tsc: 拿真实的 Prisma 类型钉住「末位必须是本模型的 { id }」。每条 @ts-expect-error
// 都是一个必须编译不过的写法, 哪天它编译得过了, tsc 会报这条指令没用上
const typeContract = async (
  prisma: KunDb,
  input: KunPageInput,
  sortOrder: Prisma.SortOrder,
  sortField: 'created' | 'download'
) => {
  // 字面量: 非唯一键 + 主键收尾。select 对结果类型的窄化要保住
  const ratings = await prisma.patch_rating.findMany({
    where: { patch_id: 1 },
    select: { id: true },
    ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
  })
  void ratings[0].id
  // @ts-expect-error 没 select 的字段不在结果类型里
  void ratings[0].created

  // include 的结果类型同样保住
  const comments = await prisma.patch_comment.findMany({
    include: { user: { select: { name: true } } },
    ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
  })
  void comments[0].user.name

  // 只按主键排
  await prisma.admin_log.findMany({
    ...kunOffsetSlice(0, 1, [{ id: 'desc' }])
  })

  // 末位的方向可以是变量, 前面的键可以是带类型的变量
  const head: Prisma.patch_resourceOrderByWithRelationInput =
    sortField === 'download'
      ? { download: sortOrder }
      : { [sortField]: sortOrder }
  await prisma.patch_resource.findMany({
    select: { id: true },
    ...kunPageSlice(input, [head, { id: sortOrder }])
  })

  // nulls 对象形态的键
  await prisma.patch.findMany({
    ...kunPageSlice(input, [
      { released_sort: { sort: sortOrder, nulls: 'last' } },
      { id: 'desc' }
    ])
  })

  // 先存进变量再展开: 方向的字面量类型要留得住 (推断成 string 就进不了 findMany)
  const slice = kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
  await prisma.patch_rating.findMany({ where: { patch_id: 1 }, ...slice })

  // 变量形式: 产出方的返回类型是末位为主键的元组 (buildGalgameOrderBy)
  const galgameOrderBy = buildGalgameOrderBy('created', sortOrder)
  await prisma.patch.findMany({
    select: { id: true },
    ...kunPageSlice(input, galgameOrderBy)
  })

  // 关系表按关系那一侧排序: 展开之后再以关系行自己的主键收尾
  await prisma.patch_tag_relation.findMany({
    where: { tag_id: 1 },
    ...kunPageSlice(input, [
      ...galgameOrderBy.map((patch) => ({ patch })),
      { id: 'desc' }
    ])
  })

  // @ts-expect-error 缺主键收尾
  kunPageSlice(input, [{ created: 'desc' }])
  // @ts-expect-error 空数组
  kunPageSlice(input, [])
  // @ts-expect-error 主键不在末位
  kunPageSlice(input, [{ id: 'desc' }, { created: 'desc' }])
  // @ts-expect-error 缺主键收尾 (kunOffsetSlice 同样约束)
  kunOffsetSlice(0, 10, [{ count: 'desc' }])

  // 普通的数组变量: 类型证明不了它的末位是主键
  const plain: Prisma.patch_ratingOrderByWithRelationInput[] = [
    { created: 'desc' },
    { id: 'desc' }
  ]
  // @ts-expect-error 普通 X[] 变量
  kunPageSlice(input, plain)

  // 关系表只按关系那一侧排序: 末位是 { patch: { id } }, 不是关系行自己的主键
  // @ts-expect-error 末位是关系字段
  kunPageSlice(input, [{ created: 'desc' }, { patch: { id: 'desc' } }])

  // 带类型的变量当末位: 它的 id 是可选的, 证明不了排的是主键
  // @ts-expect-error 末位的 id 可选
  kunPageSlice(input, [head])

  // 原语不认识模型, 键对不对由 findMany 的参数类型把关
  // @ts-expect-error 键名拼错
  await prisma.patch_rating.findMany({
    ...kunPageSlice(input, [{ craeted: 'desc' }, { id: 'desc' }])
  })
  // @ts-expect-error 别的模型的列
  await prisma.patch_rating.findMany({
    ...kunPageSlice(input, [{ count: 'desc' }, { id: 'desc' }])
  })
}

describe('类型', () => {
  it('编译期约束 (由 pnpm typecheck 执行)', () => {
    expect(typeContract).toBeTypeOf('function')
  })
})
