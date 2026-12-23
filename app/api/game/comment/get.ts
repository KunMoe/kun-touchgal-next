import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { Prisma } from '~/prisma/generated/prisma/client'
import { getGameCommentSchema } from '~/validations/game'
import type { KunViewer } from '~/server/viewer/contentVisibility'
import { withGameCommentPageCache } from '~/server/game/comment/cache'
import {
  persistCommentHtml,
  resolveCommentHtml,
  type StaleCommentHtml
} from '~/server/game/comment/html'
import { can } from '~/constants/permission'
import type { GameComment } from '~/types/api/game'
import { COMMENT_STATUS } from '~/constants/contentStatus'
import { visibleSql, visibleWhere } from '~/server/content/visibility'
import { isExistingGame } from '../_queries'
import { commentDtoSelect, findCommentRoot, toGameComment } from './_dto'
import { KUN_EMPTY_SAFE_HTML } from '~/server/render/renderKunMarkdown'
import { kunPageSlice } from '~/server/db/offsetPage'

// 共享缓存基线视角: status=0 公开可见, isLike 一律 false
const PUBLIC_VIEWER: KunViewer = { uid: 0, role: 0 }

// 管理员可见他人待审核内容, 有自己待审 (status=1) 评论的用户可见自己的待审,
// 两者响应都不同于公开基线, 必须绕过共享缓存走完整视角
const shouldBypassCommentCache = async (gameId: number, viewer: KunViewer) => {
  if (can(viewer, 'content.viewPending')) {
    return true
  }
  if (viewer.uid <= 0) {
    return false
  }

  const pendingCount = await prisma.game_comment.count({
    where: {
      game_id: gameId,
      user_id: viewer.uid,
      status: COMMENT_STATUS.pending
    }
  })
  return pendingCount > 0
}

// 深链定位: 找到目标评论所属的根评论并换算其所在页
const resolveCurrentPage = async (
  input: z.infer<typeof getGameCommentSchema>,
  viewer: KunViewer
) => {
  const { gameId, page, limit, commentId } = input
  const resourceId = input.resourceId ?? null
  if (!commentId) {
    return page
  }

  const rootComment = await findCommentRoot(prisma, commentId, gameId, viewer)
  if (!rootComment) {
    return page
  }
  // 目标评论不属于请求的评论区 (game 评论区 vs 某资源评论区):
  // 直接返回请求页, 避免把跨上下文页码写入共享分页缓存
  if ((rootComment.resource_id ?? null) !== resourceId) {
    return page
  }

  const commentsBeforeTargetRoot = await prisma.game_comment.count({
    where: {
      game_id: gameId,
      parent_id: null,
      resource_id: resourceId,
      AND: [
        visibleWhere('comment', viewer),
        {
          OR: [
            { created: { gt: rootComment.created } },
            {
              AND: [
                { created: rootComment.created },
                { id: { gt: rootComment.id } }
              ]
            }
          ]
        }
      ]
    }
  })

  return Math.floor(commentsBeforeTargetRoot / limit) + 1
}

// 构建某一页的评论树与总数 (isLike 一律 false, 由调用方按 uid 叠加)
const buildCommentPage = async (
  gameId: number,
  resourceId: number | null,
  limit: number,
  currentPage: number,
  viewer: KunViewer
): Promise<{ comments: GameComment[]; total: number }> => {
  const visibilityWhere = visibleWhere('comment', viewer)

  const commentSelect = commentDtoSelect(gameId)

  const rootWhere = {
    game_id: gameId,
    parent_id: null,
    resource_id: resourceId,
    ...visibilityWhere
  }

  const [total, rootComments] = await Promise.all([
    prisma.game_comment.count({ where: rootWhere }),
    prisma.game_comment.findMany({
      where: rootWhere,
      ...kunPageSlice({ page: currentPage, limit }, [
        { created: 'desc' },
        { id: 'desc' }
      ]),
      select: commentSelect
    })
  ])

  const rootIds = rootComments.map((c) => c.id)

  let descendantComments: typeof rootComments = []
  if (rootIds.length > 0) {
    const descendantIdRows = await prisma.$queryRaw<{ id: number }[]>`
      WITH RECURSIVE descendants AS (
        SELECT id, parent_id
        FROM patch_comment
        WHERE parent_id IN (${Prisma.join(rootIds)})
          AND patch_id = ${gameId}
          AND ${visibleSql('comment', viewer, 'patch_comment')}
        UNION ALL
        SELECT pc.id, pc.parent_id
        FROM patch_comment pc
        INNER JOIN descendants d ON pc.parent_id = d.id
        WHERE pc.patch_id = ${gameId}
          AND ${visibleSql('comment', viewer, 'pc')}
      )
      SELECT id FROM descendants
    `
    const descendantIds = descendantIdRows.map((r) => r.id)

    if (descendantIds.length > 0) {
      descendantComments = await prisma.game_comment.findMany({
        where: { id: { in: descendantIds }, ...visibilityWhere },
        select: commentSelect
      })
    }
  }

  const commentMap = new Map(
    [...rootComments, ...descendantComments].map((c) => [c.id, c])
  )
  const rootIdSet = new Set(rootIds)

  const findRootId = (commentId: number): number | null => {
    let cursor = commentMap.get(commentId)
    while (cursor && cursor.parent_id !== null) {
      cursor = commentMap.get(cursor.parent_id)
    }
    return cursor ? cursor.id : null
  }

  const replyMap = new Map<number, typeof descendantComments>()
  for (const comment of descendantComments) {
    const rootId = findRootId(comment.id)
    if (rootId !== null && rootIdSet.has(rootId)) {
      const bucket = replyMap.get(rootId)
      if (bucket) {
        bucket.push(comment)
      } else {
        replyMap.set(rootId, [comment])
      }
    }
  }

  const allComments = [...rootComments, ...descendantComments]
  // 版本落后的历史评论回落实时渲染。resolveCommentHtml 不会 reject: 渲染不出来的
  // 评论只把自己降级成纯文本, 不拖垮整页
  const staleRenders: StaleCommentHtml[] = []
  const htmlEntries = await Promise.all(
    allComments.map(async (c) => {
      const { html, heal } = await resolveCommentHtml(c)
      if (heal !== null) {
        staleRenders.push(heal)
      }
      return [c.id, html] as const
    })
  )
  const htmlMap = new Map(htmlEntries)

  // 写回自愈不阻塞本次响应, 失败时下次请求幂等重试
  if (staleRenders.length > 0) {
    void persistCommentHtml(staleRenders).catch(() => undefined)
  }

  const comments: GameComment[] = rootComments.map((comment) => {
    const replies = replyMap.get(comment.id) || []

    const replyComments: GameComment[] = replies
      .sort(
        (a, b) => new Date(a.created).getTime() - new Date(b.created).getTime()
      )
      .map((reply) => {
        const directParent = commentMap.get(reply.parent_id!)
        const isReplyToRoot = reply.parent_id === comment.id

        return toGameComment(reply, {
          html: htmlMap.get(reply.id) ?? KUN_EMPTY_SAFE_HTML,
          isLike: false,
          rootId: comment.id,
          replyToUser: !isReplyToRoot && directParent ? directParent.user : null
        })
      })

    return toGameComment(
      comment,
      {
        html: htmlMap.get(comment.id) ?? KUN_EMPTY_SAFE_HTML,
        isLike: false,
        rootId: null,
        replyToUser: null
      },
      replyComments
    )
  })

  return { comments, total }
}

// 树只有根与其直接回复两层, 收集全部评论 id 用于 isLike 叠加
const collectCommentIds = (comments: GameComment[]) => {
  const ids: number[] = []
  for (const comment of comments) {
    ids.push(comment.id)
    for (const reply of comment.reply) {
      ids.push(reply.id)
    }
  }
  return ids
}

const applyCommentLikes = async (comments: GameComment[], uid: number) => {
  if (uid <= 0 || comments.length === 0) {
    return
  }

  const ids = collectCommentIds(comments)
  const likedRows = await prisma.user_game_comment_like_relation.findMany({
    where: { user_id: uid, comment_id: { in: ids } },
    select: { comment_id: true }
  })
  const likedSet = new Set(likedRows.map((r) => r.comment_id))

  for (const comment of comments) {
    comment.isLike = likedSet.has(comment.id)
    for (const reply of comment.reply) {
      reply.isLike = likedSet.has(reply.id)
    }
  }
}

export const getGameComment = async (
  input: z.infer<typeof getGameCommentSchema>,
  viewer: KunViewer
) => {
  const { gameId, limit } = input
  const resourceId = input.resourceId ?? null

  // 评论区随所属资源关闭 (utils/content/policy.ts 的 isCommentContainerVisible): 资源对 viewer
  // 不可见时整个评论区按不存在处理。同一评论区里的评论共用这一个资源, 所以只在入口判一次,
  // 下面的共享缓存与按页查询不用再带资源条件
  if (resourceId) {
    const resource = await prisma.game_resource.findFirst({
      where: {
        id: resourceId,
        game_id: gameId,
        ...visibleWhere('resource', viewer)
      },
      select: { id: true }
    })
    if (!resource) {
      return '未找到该资源'
    }
  }

  const bypass = await shouldBypassCommentCache(gameId, viewer)
  const effectiveViewer = bypass ? viewer : PUBLIC_VIEWER

  const currentPage = await resolveCurrentPage(input, effectiveViewer)

  const buildPage = () =>
    buildCommentPage(gameId, resourceId, limit, currentPage, effectiveViewer)

  // 评论区确实存在才进共享缓存: 资源评论区在入口已按 (id, game_id) 查到过, 作品评论区在这里查
  const shared =
    !bypass && (resourceId !== null || (await isExistingGame(gameId)))

  const { comments, total } = shared
    ? await withGameCommentPageCache(
        gameId,
        resourceId,
        currentPage,
        limit,
        buildPage
      )
    : await buildPage()

  await applyCommentLikes(comments, viewer.uid)

  return { comments, total, currentPage }
}
