import { randomUUID } from 'crypto'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import { dbContractUrl, openDbContract } from '~/server/db/__tests__/dbContract'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'
import type { PatchComment, PatchResource } from '~/types/api/patch'

// 发布 / 编辑的响应与随后那次 GET 里的同一条在真实 PostgreSQL 上逐字段相等 (运行方式见
// server/db/__tests__/dbContract.ts)。前端把写接口的响应整条换进列表 (Resource.tsx、
// upsertComment), 所以两者必须出自同一份投影与映射: 点赞数的过滤、访客自己的点赞关系、
// 被拦截后的状态、评论在树里的位置 (所在根评论、回复了谁) 都要与读侧一致。单测 mock 掉
// Prisma 之后只看得到传进去的参数, 看不到编译出的查询读回来的到底是什么。
// Redis 用测试环境的死端口 (缓存全部回落到库, 频率预算放行); 搜索与 S3 的即时消费换成空实现

const moderation = vi.hoisted(() => ({
  plan: { queue: false, intercept: false, dryRun: false } as unknown
}))

vi.mock('~/lib/meilisearch', () => ({ getMeiliClient: () => null }))
vi.mock('~/server/storage/s3Outbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/server/storage/s3Outbox')>()),
  kickS3DeletionDrain: () => undefined
}))
// 送审计划由用例决定: 不读审核配置, 被拦截时也不建任务
vi.mock('~/server/moderation/submit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/server/moderation/submit')>()),
  planTextModeration: async () => moderation.plan
}))

const SKIP = { queue: false, intercept: false, dryRun: false }
const INTERCEPT = { queue: false, intercept: true, dryRun: false }

describe.skipIf(!dbContractUrl)(
  'write responses match the list on real PostgreSQL',
  () => {
    let prisma: Awaited<ReturnType<typeof openDbContract>>
    let resource: {
      create: typeof import('~/app/api/patch/resource/create').createPatchResource
      update: typeof import('~/app/api/patch/resource/update').updatePatchResource
      list: typeof import('~/app/api/patch/resource/get').getPatchResource
    }
    let comment: {
      create: typeof import('~/app/api/patch/comment/create').createPatchComment
      update: typeof import('~/app/api/patch/comment/update').updateComment
      page: typeof import('~/app/api/patch/comment/get').getPatchComment
    }
    let userIds: number[] = []
    let patchIds: number[] = []

    beforeAll(async () => {
      prisma = await openDbContract()
      resource = {
        create: (await import('~/app/api/patch/resource/create'))
          .createPatchResource,
        update: (await import('~/app/api/patch/resource/update'))
          .updatePatchResource,
        list: (await import('~/app/api/patch/resource/get')).getPatchResource
      }
      comment = {
        create: (await import('~/app/api/patch/comment/create'))
          .createPatchComment,
        update: (await import('~/app/api/patch/comment/update')).updateComment,
        page: (await import('~/app/api/patch/comment/get')).getPatchComment
      }
    })

    afterEach(async () => {
      await prisma.search_outbox.deleteMany({
        where: { patch_id: { in: patchIds } }
      })
      await prisma.patch.deleteMany({ where: { id: { in: patchIds } } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
      userIds = []
      patchIds = []
      moderation.plan = SKIP
    })

    afterAll(async () => {
      await prisma?.$disconnect()
    })

    const newUser = async (role: 1 | 2 = 2) => {
      const user = await prisma.user.create({
        data: {
          name: randomUUID().slice(0, 17),
          email: `${randomUUID()}@example.com`,
          password: 'x',
          role
        }
      })
      userIds.push(user.id)
      return {
        ...user,
        actor: kunTestActor({ uid: user.id, role, name: user.name }),
        viewer: { uid: user.id, role }
      }
    }

    const newPatch = async (userId: number) => {
      const patch = await prisma.patch.create({
        data: {
          unique_id: randomUUID().slice(0, 8),
          name: '写响应契约',
          introduction: '用来核对写接口响应的游戏介绍文本',
          content_limit: 'sfw',
          released: '2025-12-31',
          user_id: userId
        }
      })
      patchIds.push(patch.id)
      return patch
    }

    describe('resource', () => {
      const input = (patchId: number, name: string) => ({
        patchId,
        section: 'patch',
        name,
        note: '备注',
        type: ['patch'],
        language: ['zh-cn'],
        platform: ['windows'],
        emulatorType: [],
        modelName: '',
        links: [
          {
            storage: 'user' as const,
            content: 'https://example.com/file',
            size: '1 MB',
            code: '',
            password: ''
          }
        ]
      })

      const listed = async (
        patchId: number,
        viewer: { uid: number; role: number },
        id: number
      ) => (await resource.list({ patchId }, viewer)).find((r) => r.id === id)

      it('发布与编辑的响应等于列表里的那一条: 点赞数、操作者的点赞状态、拦截后的状态', async () => {
        const author = await newUser()
        const other = await newUser(1)
        const patch = await newPatch(author.id)
        // 已有一条资源: 新发布的不走首次人工审批
        await prisma.patch_resource.create({
          data: {
            patch_id: patch.id,
            user_id: author.id,
            section: 'patch',
            type: ['patch'],
            language: ['zh-cn'],
            platform: ['windows'],
            emulator_type: []
          }
        })

        const created = (await resource.create(
          input(patch.id, '新资源'),
          author.actor
        )) as PatchResource
        expect(created).toMatchObject({ status: 0, likeCount: 0 })
        expect(await listed(patch.id, author.viewer, created.id)).toEqual(
          created
        )

        await prisma.user_patch_resource_like_relation.createMany({
          data: [
            { user_id: author.id, resource_id: created.id },
            { user_id: other.id, resource_id: created.id }
          ]
        })

        const edited = (await resource.update(
          { ...input(patch.id, '改过的名字'), resourceId: created.id },
          author.actor,
          'front'
        )) as PatchResource
        expect(edited).toMatchObject({
          name: '改过的名字',
          likeCount: 2,
          isLike: true
        })
        expect(await listed(patch.id, author.viewer, created.id)).toEqual(
          edited
        )
        // 另一位访客看到的是同一条, 只有自己的点赞状态不同
        expect(await listed(patch.id, other.viewer, created.id)).toEqual(edited)

        moderation.plan = INTERCEPT
        const held = (await resource.update(
          { ...input(patch.id, '被拦下的名字'), resourceId: created.id },
          author.actor,
          'front'
        )) as PatchResource
        expect(held).toMatchObject({ status: 3, likeCount: 2, isLike: true })
        // 作者看得到自己待审核的资源 (绕过共享缓存的那一支)
        expect(await listed(patch.id, author.viewer, created.id)).toEqual(held)
      })
    })

    describe('comment', () => {
      const pageOf = async (
        patchId: number,
        viewer: { uid: number; role: number }
      ) => {
        const page = await comment.page({ patchId, page: 1, limit: 30 }, viewer)
        if (typeof page === 'string') {
          throw new Error(page)
        }
        return page.comments
      }

      const post = async (
        actor: ReturnType<typeof kunTestActor>,
        patchId: number,
        parentId: number | null,
        content: string
      ) =>
        (await comment.create(
          { patchId, parentId, content, isSpoiler: false },
          actor
        )) as PatchComment

      // 编辑的响应多带一个过渡字段 contentHtml (update.ts), 列表里没有
      const edit = async (
        actor: ReturnType<typeof kunTestActor>,
        commentId: number,
        content: string
      ) => {
        const result = await comment.update(
          { commentId, content, isSpoiler: false },
          actor
        )
        if (typeof result === 'string') {
          throw new Error(result)
        }
        const { contentHtml, ...dto } = result
        expect(contentHtml).toBe(dto.content)
        return dto
      }

      it('一级评论、回复、回复的回复: 响应等于分页里的那一条, 树的位置按分页的语义', async () => {
        const x = await newUser()
        const y = await newUser()
        const z = await newUser()
        const patch = await newPatch(x.id)

        const root = await post(x.actor, patch.id, null, '一级评论')
        const reply = await post(y.actor, patch.id, root.id, '回复一级评论')
        const nested = await post(z.actor, patch.id, reply.id, '回复的回复')

        expect(root).toMatchObject({ parentId: null, replyToUser: null })
        expect(reply).toMatchObject({
          parentId: root.id,
          replyToId: root.id,
          replyToUser: null
        })
        expect(nested).toMatchObject({
          parentId: root.id,
          replyToId: reply.id,
          replyToUser: { id: y.id, name: y.name, avatar: y.avatar }
        })

        const [listedRoot] = await pageOf(patch.id, z.viewer)
        expect({ ...listedRoot, reply: [] }).toEqual(root)
        expect(listedRoot.reply).toEqual([reply, nested])
      })

      it('编辑: 响应等于分页里的那一条, 带点赞数、编辑者的点赞状态与拦截后的状态', async () => {
        const x = await newUser()
        const y = await newUser()
        const patch = await newPatch(x.id)
        const root = await post(x.actor, patch.id, null, '一级评论')
        const reply = await post(y.actor, patch.id, root.id, '回复')
        const nested = await post(x.actor, patch.id, reply.id, '回复的回复')
        await prisma.user_patch_comment_like_relation.createMany({
          data: [
            { user_id: x.id, comment_id: nested.id },
            { user_id: y.id, comment_id: nested.id }
          ]
        })

        const edited = await edit(x.actor, nested.id, '改过的回复')
        expect(edited).toMatchObject({
          parentId: root.id,
          replyToUser: { id: y.id },
          likeCount: 2,
          isLike: true,
          status: 0
        })
        const [afterEdit] = await pageOf(patch.id, x.viewer)
        expect(afterEdit.reply.find((c) => c.id === nested.id)).toEqual(edited)

        const editedRoot = await edit(x.actor, root.id, '改过的一级评论')
        const [afterRootEdit] = await pageOf(patch.id, x.viewer)
        expect({ ...afterRootEdit, reply: [] }).toEqual(editedRoot)

        moderation.plan = INTERCEPT
        const held = await edit(x.actor, nested.id, '被拦下的回复')
        expect(held).toMatchObject({ status: 1, likeCount: 2, isLike: true })
        // 作者看得到自己待审核的评论 (绕过共享缓存的那一支)
        const [afterHold] = await pageOf(patch.id, x.viewer)
        expect(afterHold.reply.find((c) => c.id === nested.id)).toEqual(held)
      })

      // 写路径按结构上溯求根, 不按操作者的可见性: 上溯链上隔着一条别人待审核的评论时,
      // 按可见性走就找不到根, 发布会报 500。这样回出来的位置是结构上的根, 而操作者刷新
      // 之后在分页里看不到这条 (分页只沿可见的评论往下走), 是刻意接受的边缘情况
      it('上溯链上隔着别人待审核的评论: 照样按结构求根, 不报错', async () => {
        const x = await newUser()
        const y = await newUser()
        const z = await newUser()
        const patch = await newPatch(x.id)
        const root = await post(x.actor, patch.id, null, '一级评论')
        const middle = await post(y.actor, patch.id, root.id, '中间那条')
        const leaf = await post(z.actor, patch.id, middle.id, '回复中间那条')
        // 中间那条的编辑被拦下, 转为待审核: 只有 y 与管理员看得到
        await prisma.patch_comment.update({
          where: { id: middle.id },
          data: { status: 1 }
        })

        const posted = await post(x.actor, patch.id, leaf.id, '回复最下面那条')

        expect(posted).toMatchObject({
          parentId: root.id,
          replyToId: leaf.id,
          replyToUser: { id: z.id }
        })
      })
    })
  }
)
