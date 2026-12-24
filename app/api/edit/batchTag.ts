import { kunTx } from '~/server/db/tx'
import {
  createTerms,
  readTermIds,
  resolveExistingTerms,
  tagTerms
} from '~/server/term/identity'
import { normalizeStringArray } from '~/utils/normalizeStringArray'
import type { KunTx } from '~/prisma/index'

// 手动标签的一次修改意图: 按 id 移除、按名新增。不携带「现存标签的全集」, 所以表单基线
// 陈旧、名字在往返中被改写都不会变成关联的增删; 两项都为空就是不动, 「清空」要把现存
// 标签的 id 列全
export interface ManualTagChange {
  removeTagIds: number[]
  addTagNames: string[]
}

// 首参是事务客户端: 现在由下面的 saveManualTagChange 单独开事务调用, 以后要并进
// 「一次保存一个事务」只需改调用点
export const applyManualTagChange = async (
  tx: KunTx,
  gameId: number,
  change: ManualTagChange,
  uid: number
): Promise<{ changed: boolean }> => {
  const addNames = normalizeStringArray(change.addTagNames)
  const removeIds = [...new Set(change.removeTagIds)]
  if (!addNames.length && !removeIds.length) {
    return { changed: false }
  }

  // 输入串解析到规范标签 (名字优先, 再按别名, 规则在 server/term/identity.ts): 输入别名时
  // 只关联规范标签而不新建重复标签
  const resolved = await resolveExistingTerms(tx, tagTerms, addNames, {
    matchAlias: true
  })
  const resolvedTagIds = new Set(resolved.values())
  const namesToCreate = addNames.filter((name) => !resolved.has(name))

  // 只移除这个 Galgame 确实关联着的: 表单基线陈旧时带来的 id (已被别人解除、标签已删)
  // 落空即可
  const relatedToRemove = removeIds.length
    ? await tx.orm.public.game_tag_relation
        .where({ game_id: gameId })
        .where((link) => link.tag_id.in(removeIds))
        .select('tag_id')
        .all()
    : []
  // 正要移除的标签又被按名字或别名加了回来时, 它同时落在候删集与解析集; 事务内先 INSERT
  // 后 DELETE, 插入因已存在而跳过、随后的 DELETE 会把它删掉, 故从删除集剔除
  const tagIdsToRemove = relatedToRemove
    .map((relation) => relation.tag_id)
    .filter((id) => !resolvedTagIds.has(id))

  // 计数触发器只保证单语句内按 tag_id 升序加锁; 本事务先 INSERT 后 DELETE, 两语句锁集
  // 分离, 与反向并发编辑成环死锁。第一条取锁的语句对并集升序预加锁建立全序 (前面的读不
  // 取行锁)。FOR NO KEY UPDATE 与 FK RI 的 KEY SHARE 相容, 只串行化触发器 UPDATE count
  // 的竞争者。新建的 tag 不入锁集: 未提交的新行对并发事务不可见, 无竞争者
  const lockIds = [...new Set([...resolvedTagIds, ...tagIdsToRemove])].sort(
    (a, b) => a - b
  )
  if (lockIds.length > 0) {
    await tx.orm.public.game_tag
      .where((tag) => tag.id.in(lockIds))
      .select('id')
      .orderBy((tag) => tag.id.asc())
      .forNoKeyUpdate()
      .all()
  }

  // 新标签按名排序后一条语句插入、跳过并发方刚建好的同名行 (否则撞唯一索引,
  // 而这时 game 的主事务已经提交), 再按名回读拿到那一行; 见 createTerms
  const createdCount = await createTerms(
    tx,
    tagTerms,
    namesToCreate,
    (name) => ({
      user_id: uid,
      name,
      source: 'self'
    })
  )
  const newTagIds = await readTermIds(tx, tagTerms, namesToCreate)

  const tagIdsToRelate = [...resolvedTagIds, ...newTagIds.values()]
  const inserted =
    tagIdsToRelate.length > 0
      ? await tx.orm.public.game_tag_relation.createAndCount(
          tagIdsToRelate.map((tagId) => ({
            game_id: gameId,
            tag_id: tagId
          })),
          { onConflict: 'skip' }
        )
      : 0

  const deleted =
    tagIdsToRemove.length > 0
      ? await tx.orm.public.game_tag_relation
          .where({ game_id: gameId })
          .where((link) => link.tag_id.in(tagIdsToRemove))
          .deleteAndCount()
      : 0

  return {
    changed: createdCount > 0 || inserted > 0 || deleted > 0
  }
}

export const saveManualTagChange = async (
  gameId: number,
  change: ManualTagChange,
  uid: number
): Promise<{ changed: boolean }> => {
  if (!change.removeTagIds.length && !change.addTagNames.length) {
    return { changed: false }
  }

  // 这一步排在 game 主事务提交之后, 一次事务冲突不重放就成了「字段已保存、随后 500」。
  // 预锁挡不住全部互等: 新标签被并发事务抢先建好时, 回读到的那一行不在预锁集里。
  // 事务体的读与写都走 tx、输出只走返回值, 整段重放是安全的
  const result = await kunTx(
    'edit.manualTag',
    ({ tx }) => applyManualTagChange(tx, gameId, change, uid),
    { timeout: 60000, retry: 2 }
  )
  // 回调里没有 fail, 走不到字符串结果
  if (typeof result === 'string') {
    throw new Error(result)
  }
  return result
}
