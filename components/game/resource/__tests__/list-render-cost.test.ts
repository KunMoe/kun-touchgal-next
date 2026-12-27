import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RESOURCE_STATUS } from '~/constants/contentStatus'
import { KUN_ROLE } from '~/constants/role'
import { toKunIsoDate } from '~/utils/isoDate'
import type { GameResource } from '~/types/api/game'

// 资源 tab 取到数据后一次画出全部卡片 (WEBPERF-2). 原来每张卡片都带一个操作菜单, 没有权限的
// 访客看到的是两项全禁用的菜单; 4x CPU 降速、33 张卡片时最长的主线程任务 141ms, 去掉无用的
// 菜单后 99ms, 再放进 transition 分段渲染后 56ms

const viewer = vi.hoisted(() => ({ uid: 0, role: 1 }))

vi.mock('~/store/userStore', () => ({
  useUserStore: (selector: (state: { user: typeof viewer }) => unknown) =>
    selector({ user: viewer })
}))
vi.mock('~/components/kun/KunRouterProvider', () => ({
  useKunRouter: () => ({ push: vi.fn() }),
  useKunNextRouter: () => ({ push: vi.fn() })
}))

import { ResourceTabs } from '../Tabs'

const AUTHOR_UID = 7

const resource = (id: number, status: number): GameResource => ({
  id,
  name: `资源 ${id}`,
  section: 'galgame',
  uniqueId: 'abcd1234',
  type: ['pc'],
  language: ['zh-Hans'],
  note: '',
  platform: ['windows'],
  emulatorType: [],
  modelName: '',
  download: 0,
  links: [],
  status,
  userId: AUTHOR_UID,
  gameId: 1,
  created: toKunIsoDate(new Date('2026-01-01T00:00:00.000Z')),
  likeCount: 0,
  isLike: false,
  user: { id: AUTHOR_UID, name: 'kun', avatar: '', role: 1, resourceCount: 1 }
})

const renderMenus = (status: number) => {
  const html = renderToString(
    createElement(ResourceTabs, {
      vndbId: '',
      resources: [resource(1, status)],
      setEditResource: vi.fn(),
      onOpenEdit: vi.fn(),
      onOpenDelete: vi.fn(),
      setDeleteResourceId: vi.fn(),
      updateResourceLocal: vi.fn(),
      targetResourceId: null,
      targetResourceSection: null,
      isViewRestored: false
    })
  )
  // 卡片确实画出来了, 数到 0 个菜单才有意义
  expect(html).toContain('id="resource-1"')
  return html.match(/aria-label="资源操作"/g)?.length ?? 0
}

describe('资源卡片的操作菜单只给能编辑这条资源的人', () => {
  beforeEach(() => {
    viewer.uid = 0
    viewer.role = KUN_ROLE.USER
  })

  it.each([
    ['游客', 0, KUN_ROLE.USER, 0],
    ['别的用户', 8, KUN_ROLE.USER, 0],
    ['别的创作者', 8, KUN_ROLE.CREATOR, 0],
    ['作者', AUTHOR_UID, KUN_ROLE.USER, 1],
    ['管理员', 9, KUN_ROLE.ADMIN, 1],
    ['超级管理员', 9, KUN_ROLE.SUPER_ADMIN, 1]
  ])('%s', (_name, uid, role, expected) => {
    viewer.uid = uid
    viewer.role = role
    expect(renderMenus(RESOURCE_STATUS.public)).toBe(expected)
  })

  // 作者编辑之后资源可能转为待审核: 触发按钮跟着消失的话, 编辑弹窗关闭后焦点没有归处
  it('待审核时作者的菜单仍在 (只置灰)', () => {
    viewer.uid = AUTHOR_UID
    expect(renderMenus(RESOURCE_STATUS.pending)).toBe(1)
  })
})

describe('资源列表在 transition 里挂载', () => {
  const source = readFileSync(
    fileURLToPath(new URL('../Resource.tsx', import.meta.url)),
    'utf-8'
  )

  // 只包住其中一个的话, ResourceTabs 会先拿着空列表挂载, 或者先画完列表才退出加载态
  it('列表与退出加载态在同一个 transition 里', () => {
    expect(source).toMatch(
      /startTransition\(\(\) => \{\s*setResources\(res\)\s*setLoading\(false\)\s*\}\)/
    )
  })

  // 除此之外只有失败分支退出加载态; 放回 finally 会抢在 transition 之前提交
  it('transition 之外只有失败分支退出加载态', () => {
    expect(source.match(/setLoading\(false\)/g)).toHaveLength(2)
    expect(source).toMatch(
      /if \(typeof res === 'string'\) \{\s*toast\.error\(res\)\s*setError\(res\)\s*setLoading\(false\)\s*return\s*\}/
    )
  })
})
