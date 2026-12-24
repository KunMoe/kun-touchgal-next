import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  findTasksMock,
  countTasksMock,
  groupTasksMock,
  findCommentsMock,
  findRatingsMock,
  findResourcesMock
} = vi.hoisted(() => ({
  findTasksMock: vi.fn(),
  countTasksMock: vi.fn(),
  groupTasksMock: vi.fn(),
  findCommentsMock: vi.fn(),
  findRatingsMock: vi.fn(),
  findResourcesMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    moderation_task: {
      all: findTasksMock,
      count: countTasksMock,
      groupBy: groupTasksMock
    },
    game_comment: { all: findCommentsMock },
    game_rating: { all: findRatingsMock },
    game_resource: { all: findResourcesMock }
  })
)

import { getUserAppeals } from '~/app/api/user/appeal/get'

const links = [
  {
    id: 21,
    storage: 's3',
    content: 'https://s3.example/patch/1/file.zip',
    size: '700 MB',
    code: '',
    password: 'pw'
  },
  {
    id: 22,
    storage: 'user',
    content: 'https://pan.example/s/abc',
    size: '2 GB',
    code: 'c0de',
    password: ''
  }
]

beforeEach(() => {
  vi.resetAllMocks()
  findTasksMock.mockResolvedValue([
    {
      id: 3,
      content_type: 'resource',
      content_id: 5,
      reject_code: 'AD',
      reviewed: null,
      appeal: null
    }
  ])
  countTasksMock.mockResolvedValue(1)
  groupTasksMock.mockResolvedValue([{ latestId: 3 }])
  findCommentsMock.mockResolvedValue([])
  findRatingsMock.mockResolvedValue([])
  findResourcesMock.mockResolvedValue([
    {
      id: 5,
      name: '标题',
      note: '介绍',
      type: ['manual'],
      model_name: '',
      status: 1,
      links,
      game: { name: '游戏' }
    }
  ])
})

describe('getUserAppeals 资源链接', () => {
  it('可申诉资源的原内容带上各条链接, 供申诉表单预填', async () => {
    const { appeals } = await getUserAppeals(7, {
      page: 1,
      limit: 10,
      state: 'all'
    })

    expect(appeals[0].state).toBe('appealable')
    expect(appeals[0].original).toEqual({ name: '标题', note: '介绍', links })
  })

  it('AI 翻译补丁的原内容带上模型型号, 其余类型不带', async () => {
    const plain = await getUserAppeals(7, { page: 1, limit: 10, state: 'all' })
    expect(plain.appeals[0].original?.modelName).toBeUndefined()

    const [resource] = await findResourcesMock()
    findResourcesMock.mockResolvedValue([
      { ...resource, type: ['manual', 'ai'], model_name: 'DeepSeek-V3' }
    ])
    const ai = await getUserAppeals(7, { page: 1, limit: 10, state: 'all' })
    expect(ai.appeals[0].original).toEqual({
      name: '标题',
      note: '介绍',
      modelName: 'DeepSeek-V3',
      links
    })
    expect(findResourcesMock.mock.calls.at(-1)?.[0].select).toMatchObject({
      type: true,
      model_name: true
    })
  })

  it('链接按展示顺序读取, 只取申诉用到的列', async () => {
    await getUserAppeals(7, { page: 1, limit: 10, state: 'all' })

    expect(findResourcesMock.mock.calls[0][0].select.links).toEqual({
      orderBy: [{ sort_order: 'asc' }],
      select: {
        id: true,
        storage: true,
        content: true,
        size: true,
        code: true,
        password: true
      }
    })
  })
})

describe('getUserAppeals 状态筛选', () => {
  const whereOf = async (
    state: Parameters<typeof getUserAppeals>[1]['state']
  ) => {
    await getUserAppeals(7, { page: 1, limit: 10, state })
    const where = findTasksMock.mock.calls.at(-1)?.[0].where
    // 列表与总数必须用同一个条件, 否则页数对不上
    expect(countTasksMock.mock.calls.at(-1)?.[0].where).toEqual(where)
    return where
  }

  // 不论筛什么状态都带着的条件: 该用户被拒、有内容可申诉的任务
  const rejected = {
    user_id: 7,
    status: 'rejected',
    dry_run: false,
    content_type: { in: ['comment', 'rating', 'resource'] },
    content_id: { not: null }
  }

  it('全部: 不加状态条件', async () => {
    expect(await whereOf('all')).toEqual(rejected)
  })

  it('可申诉: 尚未申诉, 内容仍被隐藏, 且是该内容最新的一条被拒任务', async () => {
    const where = await whereOf('appealable')

    expect(where).toMatchObject({ ...rejected, appeal: { none: {} } })
    // 评论 / 评价 / 资源各自的隐藏态
    expect(where.SQL.values).toEqual([2, 2, 1])
    expect(where.SQL.sql).toContain('FROM game_comment c WHERE c.id = ')
    expect(where.SQL.sql).toContain('FROM game_rating r WHERE r.id = ')
    expect(where.SQL.sql).toContain('FROM game_resource r WHERE r.id = ')
    expect(where.AND).toEqual([
      {
        SQL: {
          sql: expect.stringMatching(
            /^NOT EXISTS \( SELECT 1 FROM moderation_task newer .* AND newer\.id > moderation_task\.id \)$/
          ),
          values: []
        }
      }
    ])
  })

  it('已失效: 未申诉的任务里排除可申诉的', async () => {
    const appealable = await whereOf('appealable')
    const onlyAppealable = Object.fromEntries(
      Object.entries(appealable).filter(([key]) => !(key in rejected))
    )

    expect(await whereOf('unavailable')).toEqual({
      ...rejected,
      appeal: { none: {} },
      NOT: onlyAppealable
    })
  })

  it.each(['pending', 'approved', 'rejected'] as const)(
    '%s: 按申诉记录的状态筛选',
    async (state) => {
      expect(await whereOf(state)).toEqual({
        ...rejected,
        appeal: { status: state }
      })
    }
  )
})
