import { describe, expect, it } from 'vitest'
import { shapeOf } from '~/prisma/__tests__/support/queryShape'
import { kunModels } from '~/prisma/builder'
import { buildGalgameOrderBy } from '~/server/galgame/galgameQuery'
import {
  kunOffsetSlice,
  kunOrder,
  kunPageSlice,
  type KunOrderKey,
  type KunPageInput,
  type KunSortOrder
} from '~/server/db/offsetPage'
import type { KunDb } from '~/prisma/createClient'

describe('kunPageSlice / kunOffsetSlice / kunOrder', () => {
  it('页码换算成 offset, 每页数量原样作 limit', () => {
    expect(
      shapeOf(
        kunModels.game_rating.with(
          kunPageSlice({ page: 1, limit: 30 }, [{ id: 'desc' }])
        )
      )
    ).toEqual({ orderBy: [{ id: 'desc' }], offset: 0, limit: 30 })
    expect(
      shapeOf(
        kunModels.game_rating.with(
          kunPageSlice({ page: 4, limit: 25 }, [
            { created: 'desc' },
            { id: 'desc' }
          ])
        )
      )
    ).toEqual({
      orderBy: [{ created: 'desc' }, { id: 'desc' }],
      offset: 75,
      limit: 25
    })
  })

  it('kunOffsetSlice 直接收偏移量', () => {
    expect(
      shapeOf(kunModels.game.with(kunOffsetSlice(7, 1, [{ id: 'asc' }])))
    ).toEqual({ orderBy: [{ id: 'asc' }], offset: 7, limit: 1 })
  })

  it('kunOrder 只排序, 不分页', () => {
    expect(
      shapeOf(
        kunModels.game.with(kunOrder([{ created: 'desc' }, { id: 'desc' }]))
      )
    ).toEqual({ orderBy: [{ created: 'desc' }, { id: 'desc' }] })
  })

  // 接到集合上时只写排序与分页: 已经选好的条件、列与关系不会被它盖掉
  it('保留集合上已有的 where / select / include', () => {
    expect(
      shapeOf(
        kunModels.game_rating
          .where({ game_id: 3 })
          .select('id', 'created')
          .include('user', (user) => user.select('name'))
          .with(kunPageSlice({ page: 2, limit: 10 }, [{ id: 'desc' }]))
      )
    ).toEqual({
      where: { game_id: 3 },
      select: { id: true, created: true, user: { select: { name: true } } },
      orderBy: [{ id: 'desc' }],
      offset: 10,
      limit: 10
    })
  })

  // 输入对象上多出来的字段 (筛选项、搜索词) 不会漏进查询
  it('只读输入的 page 与 limit', () => {
    const input = { page: 3, limit: 5, search: 'x', sortField: 'created' }

    expect(
      shapeOf(kunModels.game.with(kunPageSlice(input, [{ id: 'desc' }])))
    ).toEqual({ orderBy: [{ id: 'desc' }], offset: 10, limit: 5 })
  })

  it('排序键可以带 nulls, 也可以隔一层关系或按关联行的数目', () => {
    expect(
      shapeOf(
        kunModels.game.with(
          kunOrder([
            { released_sort: { sort: 'desc', nulls: 'last' } },
            { rating_stat: { avg_overall: 'desc' } },
            { id: 'desc' }
          ])
        )
      ).orderBy
    ).toEqual([
      { released_sort: { sort: 'desc', nulls: 'last' } },
      { rating_stat: { avg_overall: 'desc' } },
      { id: 'desc' }
    ])
    expect(
      shapeOf(
        kunModels.game_comment.with(
          kunOrder([{ like_by: { _count: 'desc' } }, { id: 'desc' }])
        )
      ).orderBy
    ).toEqual([{ like_by: { count: 'desc' } }, { id: 'desc' }])
  })

  // 一个对象里写两列时先后没有保证, 不猜
  it('一个排序键写了两列或一列都没有时抛错', () => {
    const query = (key: KunOrderKey) => () =>
      shapeOf(kunModels.game.with(kunOrder([key, { id: 'desc' }])))

    expect(query({ created: 'desc', view: 'desc' })).toThrow('只写一列')
    expect(query({ created: undefined })).toThrow('只写一列')
    expect(query({ created: undefined, view: 'asc' })).not.toThrow()
  })
})

// 不执行, 只交给 tsc: 拿真实的模型类型钉住「末位必须是本模型的 { id }」。每条 @ts-expect-error
// 都是一个必须编译不过的写法, 哪天它编译得过了, tsc 会报这条指令没用上
const typeContract = async (
  { orm: { public: models } }: KunDb,
  input: KunPageInput,
  sortOrder: KunSortOrder,
  sortField: 'created' | 'download'
) => {
  // 字面量: 非唯一键 + 主键收尾。select 对结果类型的窄化要保住
  const ratings = await models.game_rating
    .where({ game_id: 1 })
    .select('id')
    .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
    .all()
  void ratings[0].id
  // @ts-expect-error 没 select 的字段不在结果类型里
  void ratings[0].created

  // include 的结果类型同样保住
  const comments = await models.game_comment
    .include('like_by', (like) => like.select('user_id'))
    .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
    .all()
  void comments[0].like_by[0].user_id

  // 只按主键排
  await models.admin_log.with(kunOffsetSlice(0, 1, [{ id: 'desc' }])).all()

  // 末位的方向可以是变量, 前面的键可以是带类型的变量
  const head =
    sortField === 'download'
      ? { download: sortOrder }
      : { [sortField]: sortOrder }
  await models.game_resource
    .select('id')
    .with(kunPageSlice(input, [head, { id: sortOrder }]))
    .all()

  // nulls 对象形态的键
  await models.game
    .with(
      kunPageSlice(input, [
        { released_sort: { sort: sortOrder, nulls: 'last' } },
        { id: 'desc' }
      ])
    )
    .all()

  // 先存进变量再接上去: 列名留得住, 接到没有这一列的模型上仍编译不过
  const slice = kunPageSlice(input, [
    { like_by: { _count: 'desc' } },
    { id: 'desc' }
  ])
  await models.game_comment.where({ game_id: 1 }).with(slice).all()
  // @ts-expect-error 这个模型没有 like_by
  await models.admin_log.with(slice).all()

  // 变量形式: 产出方的返回类型是末位为主键的元组 (buildGalgameOrderBy)
  await models.game
    .select('id')
    .with(kunPageSlice(input, buildGalgameOrderBy('created', sortOrder)))
    .all()

  // 关系表按关系那一侧排序, 再以关系行自己的主键收尾
  await models.game_tag_relation
    .where({ tag_id: 1 })
    .with(kunPageSlice(input, [{ game: { created: 'desc' } }, { id: 'desc' }]))
    .all()

  // @ts-expect-error 缺主键收尾
  kunPageSlice(input, [{ created: 'desc' }])
  // @ts-expect-error 空数组
  kunPageSlice(input, [])
  // @ts-expect-error 主键不在末位
  kunPageSlice(input, [{ id: 'desc' }, { created: 'desc' }])
  // @ts-expect-error 缺主键收尾 (kunOffsetSlice 同样约束)
  kunOffsetSlice(0, 10, [{ count: 'desc' }])
  // @ts-expect-error 缺主键收尾 (kunOrder 同样约束)
  kunOrder([{ created: 'desc' }])

  // 普通的数组变量: 类型证明不了它的末位是主键
  const plain: KunOrderKey[] = [{ created: 'desc' }, { id: 'desc' }]
  // @ts-expect-error 普通 X[] 变量
  kunPageSlice(input, plain)

  // 关系表只按关系那一侧排序: 末位是 { game: { id } }, 不是关系行自己的主键
  // @ts-expect-error 末位是关系字段
  kunPageSlice(input, [{ created: 'desc' }, { game: { id: 'desc' } }])

  // 带类型的变量当末位: 它的 id 是可选的, 证明不了排的是主键
  const loose: { id?: KunSortOrder } = {}
  // @ts-expect-error 末位的 id 可选
  kunPageSlice(input, [loose])

  // 原语不认识模型, 键对不对由 .with 的接收者把关
  // @ts-expect-error 键名拼错
  await models.game_rating
    .with(kunPageSlice(input, [{ craeted: 'desc' }, { id: 'desc' }]))
    .all()
  // @ts-expect-error 别的模型的列
  await models.game_rating
    .with(kunPageSlice(input, [{ count: 'desc' }, { id: 'desc' }]))
    .all()
}

describe('类型', () => {
  it('编译期约束 (由 pnpm typecheck 执行)', () => {
    expect(typeContract).toBeTypeOf('function')
  })
})
