import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pgErrors } from '~/prisma/__tests__/support/pgErrorFixtures'
import { expectSameClientTransaction } from '~/prisma/__tests__/support/sqlShape'
import { USER_FAVORITE_GAME_FOLDER_LIMIT } from '~/config/user'
import { ADVISORY_DOMAIN } from '~/server/db/locks'

// 新建收藏夹依赖的编译器输出与错误映射, 不连库: 按 uid 的通告锁是事务里的第一条语句,
// 计数与插入在同一条连接的 BEGIN / COMMIT 之间; 撞 [user_id, name] 唯一约束时事务回滚并
// 经 kunTx 的 violations 翻成同名文案

const { recorder, jsonbValue } = await vi.hoisted(async () => {
  const support = await import('~/prisma/__tests__/support/sqlRecorder')
  return {
    recorder: support.createSqlRecorder(),
    jsonbValue: support.jsonbValue
  }
})

vi.mock('~/prisma/index', () => recorder.module)

import { createFolder } from '~/app/api/user/profile/favorite/folder/create'

const input = {
  name: '想玩',
  description: '',
  isPublic: true
}

const COUNT_FOLDERS =
  /^SELECT COUNT\(\*\).*"public"\."user_game_favorite_folder"/
const INSERT_FOLDER = /^INSERT INTO "public"\."user_game_favorite_folder"/
const SELECT_CREATED_FOLDER =
  /^SELECT "user_game_favorite_folder".* WHERE "user_game_favorite_folder"\."id" = \$1$/

beforeEach(() => {
  recorder.reset()
})

describe('createFolder 发出的 SQL', () => {
  it('通告锁是事务里的第一条语句, 计数与插入在同一条连接上依次执行', async () => {
    const now = new Date('2026-12-14T00:00:00.000Z')
    recorder.reply(COUNT_FOLDERS, {
      rows: [{ total: USER_FAVORITE_GAME_FOLDER_LIMIT - 1 }]
    })
    recorder.reply(INSERT_FOLDER, { rows: [{ id: 3 }] })
    recorder.reply(SELECT_CREATED_FOLDER, {
      rows: [
        {
          id: 3,
          name: '想玩',
          description: '',
          is_public: true,
          user_id: 42,
          created: now,
          updated: now,
          game: jsonbValue({ value: '0' })
        }
      ]
    })

    await expect(createFolder(input, 42)).resolves.toEqual({
      id: 3,
      name: '想玩',
      description: '',
      is_public: true,
      isAdd: false,
      _count: { game: 0 }
    })

    const statements = recorder.take()
    const body = expectSameClientTransaction(statements, [
      /^SELECT pg_advisory_xact_lock\(\$1, \$2\)$/,
      COUNT_FOLDERS,
      INSERT_FOLDER,
      SELECT_CREATED_FOLDER
    ])
    expect(body[0].values).toEqual([ADVISORY_DOMAIN.favoriteFolderCreate, 42])
    expect(body[1].sql).toMatch(/"user_id" = \$1/)
    expect(body[1].values[0]).toBe(42)
  })

  it('已有数量达到上限时回滚, 不插入', async () => {
    recorder.reply(COUNT_FOLDERS, {
      rows: [{ total: USER_FAVORITE_GAME_FOLDER_LIMIT }]
    })

    await expect(createFolder(input, 42)).resolves.toBe(
      `您最多创建 ${USER_FAVORITE_GAME_FOLDER_LIMIT} 个收藏文件夹`
    )

    const statements = recorder.take()
    const sent = statements.map(({ sql }) => sql.split(' ')[0])
    expect(sent).toContain('ROLLBACK')
    expect(sent).not.toContain('INSERT')
    expect(sent).not.toContain('COMMIT')
  })

  it('INSERT 撞上 [user_id, name] 唯一约束: 驱动的 23505 被翻成同名文案并回滚', async () => {
    recorder.reply(INSERT_FOLDER, { error: pgErrors.uniqueViolation })

    await expect(createFolder(input, 42)).resolves.toBe(
      '您已有同名的收藏夹, 请更换名称'
    )

    const sent = recorder.take().map(({ sql }) => sql.split(' ')[0])
    expect(sent).toContain('ROLLBACK')
    expect(sent).not.toContain('COMMIT')
  })
})
