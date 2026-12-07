import type { KunTx } from '~/prisma/index'
import type { moderation_taskModel } from '~/prisma/generated/prisma/models'

// moderation_task.content_id 的解析 (T43 S2)。
// 契约: content_id 是软引用 —— 指向哪张表由 content_type 决定, 没有外键, 内容行被删除时
// 数据库不会带走任务。删除方 (server/content 的删除命令、删游戏、删号) 按 id 清理未决任务
// (deletePendingModerationTasks) 只是尽力而为: 漏掉的、并发里晚到的任务照样会被取到。
// 正确性由消费方保证: 任务的消费方 (审核 worker、applyModerationVerdict) 动手之前自己解析
// 这个引用, 不假设它指得到东西。
//
// 解析规则 (按 content_type 写死的主键探测, 不拼接任何标识符):
// - comment / rating / resource: 按主键查 patch_comment / patch_rating / patch_resource。
//   content_id 为 null 时不查, 直接算解析不到: 这三类的送审入口 (enqueueTextModeration:
//   评论与评价的发布 / 编辑、资源的发布 / 编辑) 一律在写内容行的同一个事务里带上它的 id,
//   null 指不到任何行 (裁决落地时也只是对 id 0 做一次空迁移)
// - avatar / bio: 内容挂在 user 行上, content_id 本来就是 null。任务的 user_id 外键是
//   Cascade, 任务还在, 内容就在: 恒为 true, 不查库
// - 不认识的类型不在这里判, 返回 true: 解码不出的任务由 worker 转人工, 不当成孤儿静默删掉
// 只回答「行在不在」, 不看状态: 内容是否还在待审核, 由裁决落地时的迁移命令在行锁下判定
// (apply.ts)
export const moderationContentExists = async (
  db: KunTx,
  ref: Pick<moderation_taskModel, 'content_type' | 'content_id'>
): Promise<boolean> => {
  const id = ref.content_id
  switch (ref.content_type) {
    case 'comment':
      return (
        id !== null &&
        (await db.patch_comment.findUnique({
          where: { id },
          select: { id: true }
        })) !== null
      )
    case 'rating':
      return (
        id !== null &&
        (await db.patch_rating.findUnique({
          where: { id },
          select: { id: true }
        })) !== null
      )
    case 'resource':
      return (
        id !== null &&
        (await db.patch_resource.findUnique({
          where: { id },
          select: { id: true }
        })) !== null
      )
    // avatar / bio 与不认识的类型 (见文件头)
    case 'avatar':
    case 'bio':
    default:
      return true
  }
}
