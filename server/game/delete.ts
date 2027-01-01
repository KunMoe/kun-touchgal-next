import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { prisma } from '~/prisma/index'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { enqueueResourceLinkDeletions } from './resource/_helper'
import { recordKunChanges } from '~/server/cache/publish'
import { purgeContentDerivatives } from '~/server/content/derivatives'
import { queueSearchRemove, enqueueSearchOutbox } from '~/server/search/sync'
import { kickS3DeletionDrain } from '~/server/storage/s3Outbox'
import { enqueueGameBannerDeletion } from '~/server/storage/gameBanner'
import { enqueueGameScreenshotDeletions } from '~/server/storage/gameScreenshot'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import type { KunActor } from '~/constants/role'
import type { ResourceStatus } from '~/constants/contentStatus'

const gameIdSchema = z.object({
  gameId: kunId('游戏 ID')
})

// actor: 发起删除的管理员 (路由的会话操作者; 删号清除器传执行删号的那位)
export const deleteGameById = async (
  input: z.infer<typeof gameIdSchema>,
  actor: KunActor
) => {
  const { gameId } = input

  const game = await prisma.orm.public.game.where({ id: gameId }).first()
  if (!game) {
    return '未找到该游戏'
  }

  // retry: 2: 被数据库判死锁回滚时重放 (下面写的残留, 与 LOCK_PROTOCOL 里仍开着的 R6)。回调里
  // 的写入都在库里: S3、搜索、封面都走出箱, 缓存失效在提交之后, 重放是安全的 (会重复的只有
  // 两条告警日志)
  const failure = await kunTx(
    'game.delete',
    async (ctx) => {
      const { tx: prisma } = ctx
      // 升序锁全部资源行, 再锁 game 行 (LOCK_PROTOCOL 规则 C、P: 资源行在前, 不可先锁 game 行)。
      // links 必须锁下重读: 事务外快照与级联删除之间的并发重绑会换 s3 对象, 快照入队漏删新对象
      // (级联删除绕过应用层, 永无二次机会)
      await prisma.orm.public.game_resource
        .where({ game_id: gameId })
        .select('id')
        .orderBy((resource) => resource.id.asc())
        .forUpdate()
        .all()
      // game 行取 FOR UPDATE (规则 M): 往这个游戏下面插资源 / 评论 / 评价都要它的 KS, 拿到之后
      // 新内容进不来, 排在前面的已经提交、下面的读是新语句看得见。级联会带走的内容因此要在这把
      // 锁之后才收集: 之前收集的话, 其间提交的内容随级联删掉, 它的待审任务与 s3 对象却不在
      // 清理集合里。
      // 已知残留: 上一条锁语句取快照之后、这把锁到手之前提交的新资源, 读得到却没有被行锁住。
      // 先锁住它、再去碰 game 行的事务 (编辑、删除、下载计数、审核裁决、申诉处理、在它下面
      // 发评论) 会与随后的级联互等, 由数据库判死锁回滚其一 (须删游戏、新建资源与这样一个事务
      // 三者同刻, 发生率极低)
      await prisma.orm.public.game
        .where({ id: gameId })
        .select('id')
        .forUpdate()
        .all()
      const gameResources = await prisma.orm.public.game_resource
        .where({ game_id: gameId })
        .include('links')
        .all()

      const s3Links = gameResources.flatMap((resource) =>
        resource.links
          .filter((link) => link.storage === 's3')
          .map((link) => ({ s3Key: link.s3_key }))
      )

      // 级联删除会带走该游戏的全部资源/评论/评价, 先收集 id 供删除后清理未决审核任务与申诉
      // (game 行已锁, 这个集合不会再多出行)
      const [comments, ratings] = await Promise.all([
        prisma.orm.public.game_comment
          .where({ game_id: gameId })
          .select('id')
          .all(),
        prisma.orm.public.game_rating
          .where({ game_id: gameId })
          .select('id')
          .all()
      ])

      // 截图行随 game 级联删除, 对象要趁行还在时入删除写出箱。排在 game 行的 FOR UPDATE 之后:
      // 加截图要先拿 game 行锁, 此刻读到的就是全部
      await enqueueGameScreenshotDeletions(prisma, gameId)

      // delete 是单条 DELETE … RETURNING: 返回的 banner 就是删除那一刻的指针 (换封面在同一行锁下
      // 改它, 不会漏掉并发换上的新版本)
      const deleted = kunExisting(
        await prisma.orm.public.game.where({ id: gameId }).deleteFirst()
      )
      // 事务性入队：与游戏变更原子提交，关闭崩溃丢失窗口
      await enqueueSearchOutbox(prisma, gameId)
      // 事务性入队 S3 删除：与行删除原子提交，取代提交后 Promise.all 的不可恢复删除
      await enqueueResourceLinkDeletions(prisma, s3Links)
      // 封面随游戏立即回收 (X06-01): 不留宽限期, 下架即生效
      await enqueueGameBannerDeletion(prisma, gameId, deleted.banner)

      // 内容已级联删除, 删除后再清理其未决审核任务与未处理申诉 (content_id 无外键, 用删除前收集的 id);
      // 清理置于删除后, 与 submitAppeal 的内容行锁配合, 杜绝并发申诉提交造成的 TOCTOU 孤儿。
      // 评论区的站内信这里不清: 整游戏删除留下的通知死链已裁定另案处理
      await purgeContentDerivatives(prisma, {
        comment: comments.map((comment) => comment.id),
        rating: ratings.map((rating) => rating.id),
        resource: gameResources.map((resource) => resource.id)
      })

      // 整条游戏连同它下面的内容一起消失, 之后只剩这一行能说明删的是什么、是谁删的。
      // 名字与数量取自行锁下的重读与 DELETE … RETURNING
      await recordAdminAudit(prisma, actor, {
        action: 'game.delete',
        summary: `管理员 ${actor.name} 删除了 Galgame「${deleted.name}」(ID: ${gameId}, 唯一 ID: ${deleted.unique_id}, 建档用户 ID: ${deleted.user_id})\n连带删除资源 ${gameResources.length} 个、评论 ${comments.length} 条、评价 ${ratings.length} 条`
      })

      // 资源行的状态取自上面锁下的重读
      recordKunChanges(ctx, [
        { kind: 'gameDeleted', gameId, uniqueId: game.unique_id },
        ...gameResources.map((resource) => ({
          kind: 'resource' as const,
          id: resource.id,
          gameId,
          ownerId: resource.user_id,
          before: {
            status: resource.status as ResourceStatus,
            section: resource.section
          },
          after: null
        }))
      ])
    },
    { retry: 2 }
  )
  if (typeof failure === 'string') {
    return failure
  }

  queueSearchRemove(gameId)

  // 即时消费删除出箱；抢不到锁则由定时任务兜底
  kickS3DeletionDrain()

  return {}
}
