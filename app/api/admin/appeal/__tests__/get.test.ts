import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  findAppealsMock,
  countAppealsMock,
  findCommentsMock,
  findRatingsMock,
  findResourcesMock
} = vi.hoisted(() => ({
  findAppealsMock: vi.fn(),
  countAppealsMock: vi.fn(),
  findCommentsMock: vi.fn(),
  findRatingsMock: vi.fn(),
  findResourcesMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    moderation_appeal: { all: findAppealsMock, count: countAppealsMock },
    game_comment: { all: findCommentsMock },
    game_rating: { all: findRatingsMock },
    game_resource: { all: findResourcesMock }
  })
)

import { getAppeals } from '~/app/api/admin/appeal/get'

const storedLink = {
  id: 22,
  storage: 'user',
  content: 'https://pan.example/s/old',
  size: '2 GB',
  code: 'c0de',
  password: ''
}
const appealedLink = { ...storedLink, content: 'https://pan.example/s/new' }

beforeEach(() => {
  vi.resetAllMocks()
  findAppealsMock.mockResolvedValue([
    {
      id: 1,
      content_type: 'resource',
      content_id: 5,
      status: 'pending',
      payload: {
        name: '新标题',
        note: '新介绍',
        modelName: 'DeepSeek-V3',
        links: [appealedLink]
      },
      user: { id: 7, name: 'u', avatar: '' },
      task: { reject_reason: '推广链接' },
      created: new Date(0),
      updated: new Date(0)
    }
  ])
  countAppealsMock.mockResolvedValue(1)
  findCommentsMock.mockResolvedValue([])
  findRatingsMock.mockResolvedValue([])
  findResourcesMock.mockResolvedValue([
    {
      id: 5,
      name: '标题',
      note: '介绍',
      type: ['manual', 'ai'],
      model_name: 'GPT-旧',
      status: 1,
      links: [storedLink],
      game: { name: '游戏', unique_id: 'abcd1234' }
    }
  ])
})

describe('getAppeals 资源链接', () => {
  // 管理员通过申诉后不再走 AI 复审, 他看到的必须包含将被写回的链接字段
  it('原内容与申诉内容都带上模型型号与链接字段', async () => {
    const { appeals } = await getAppeals({
      page: 1,
      limit: 10,
      status: 'pending'
    })

    expect(appeals[0].original).toEqual({
      name: '标题',
      note: '介绍',
      modelName: 'GPT-旧',
      links: [storedLink]
    })
    expect(appeals[0].payload).toEqual({
      name: '新标题',
      note: '新介绍',
      modelName: 'DeepSeek-V3',
      links: [appealedLink]
    })
    expect(findResourcesMock.mock.calls[0][0].select).toMatchObject({
      type: true,
      model_name: true
    })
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

// 管理端靠 contentHidden 预告拒绝会不会删内容: 口径须与处理申诉时的守卫一致 (只有隐藏的
// 才会被恢复或删除)。评论 / 评价的 1 是待审, 资源的 1 是隐藏, 编码不能混用
describe('getAppeals 内容是否仍隐藏', () => {
  const game = { name: '游戏', unique_id: 'abcd1234' }
  const appealOf = (content_type: string) => ({
    id: 1,
    content_type,
    content_id: 5,
    status: 'pending',
    payload: { text: '改过的' },
    user: { id: 7, name: 'u', avatar: '' },
    task: { reject_reason: '' },
    created: new Date(0),
    updated: new Date(0)
  })
  const list = async () => {
    const { appeals } = await getAppeals({
      page: 1,
      limit: 10,
      status: 'pending'
    })
    return appeals[0]
  }

  it.each([
    ['comment', [2], [0, 1]],
    ['rating', [2], [0, 1]],
    ['resource', [1], [0, 2, 3]]
  ])('%s: 只有隐藏状态算隐藏', async (type, hidden, visible) => {
    findAppealsMock.mockResolvedValue([appealOf(type)])
    // 三张表里放同一个 id, 只有申诉所指的那张表的状态算数
    const rows = (status: number, kind: string) => [
      {
        id: 5,
        content: '原文',
        short_summary: '原文',
        name: '标题',
        note: '',
        type: ['manual'],
        model_name: '',
        links: [],
        status: kind === type ? status : kind === 'resource' ? 1 : 2,
        game
      }
    ]

    for (const status of [...hidden, ...visible]) {
      findCommentsMock.mockResolvedValue(rows(status, 'comment'))
      findRatingsMock.mockResolvedValue(rows(status, 'rating'))
      findResourcesMock.mockResolvedValue(rows(status, 'resource'))

      const appeal = await list()

      expect(appeal.contentHidden).toBe(hidden.includes(status))
      expect(appeal.original).not.toBeNull()
    }
    for (const find of [findCommentsMock, findRatingsMock, findResourcesMock]) {
      expect(find.mock.calls[0][0].select.status).toBe(true)
    }
  })

  it('内容已被删除时不算隐藏', async () => {
    findAppealsMock.mockResolvedValue([appealOf('comment')])
    findResourcesMock.mockResolvedValue([])

    const appeal = await list()

    expect(appeal.original).toBeNull()
    expect(appeal.contentHidden).toBe(false)
  })
})
