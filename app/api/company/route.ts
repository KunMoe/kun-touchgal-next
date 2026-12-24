import * as z from 'zod'
import { prisma } from '~/prisma'
import { kunList } from '~/server/db/lists'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { kunViolationOf } from '~/server/db/violations'
import { recordKunChanges } from '~/server/cache/publish'
import {
  createCompanySchema,
  getCompanyByIdSchema,
  updateCompanySchema
} from '~/validations/company'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { companyTerms, findTermConflict } from '~/server/term/identity'
import { toTermItem } from '~/server/term/item'
import { companyDetailSelect, getCompanyById, toCompanyDetail } from './service'
import { invalidateCompanyListCache } from '~/server/company/cache'
import {
  enqueueSearchOutboxBatch,
  kickSearchOutboxDrain
} from '~/server/search/sync'

export const GET = kunRoute.get({
  auth: 'public',
  input: getCompanyByIdSchema,
  handler: async ({ input }) => (await getCompanyById(input)) ?? '未找到公司'
})

const rewriteCompany = async (input: z.infer<typeof updateCompanySchema>) => {
  const {
    companyId,
    name,
    primary_language,
    introduction = '',
    alias = [],
    official_website = [],
    parent_brand = []
  } = input

  const currentCompany = await prisma.orm.public.game_company
    .where({ id: companyId })
    .select('id', 'name', 'alias')
    .first()
  const conflict = await findTermConflict(prisma, companyTerms, {
    name,
    alias,
    self: currentCompany && {
      ...currentCompany,
      alias: kunList(currentCompany.alias)
    }
  })
  if (conflict) {
    return conflict
  }

  // 索引文档内嵌会社名，改名须重建全部关联 game 的文档；仅改简介/别名不入文档
  //（别名解析在查询期实时读库），无需入队
  const shouldSyncSearch = !!currentCompany && currentCompany.name !== name

  // 事务性入队：会社变更与写出箱入队原子提交，关闭崩溃丢失窗口
  const result = await kunTx(
    'company.update',
    async (ctx) => {
      const { tx } = ctx
      const newCompany = kunExisting(
        await tx.orm.public.game_company
          .with(companyDetailSelect)
          .where({ id: companyId })
          .updateFirst({
            name,
            introduction,
            alias,
            primary_language,
            official_website,
            parent_brand
          })
      )
      const gameIds = shouldSyncSearch
        ? (
            await tx.orm.public.game_company_relation
              .where({ company_id: companyId })
              .select('game_id')
              .all()
          ).map((relation) => relation.game_id)
        : []
      await enqueueSearchOutboxBatch(tx, gameIds)
      if (shouldSyncSearch) {
        recordKunChanges(ctx, [
          { kind: 'taxonomyRenamed', taxonomy: 'company', gameIds }
        ])
      }
      return { newCompany, gameIds }
    },
    // name 唯一索引兜底并发改名
    { violations: { unique: '这个会社已经存在了' } }
  )
  if (typeof result === 'string') {
    return result
  }
  const { newCompany, gameIds } = result
  await invalidateCompanyListCache()
  if (gameIds.length > 0) {
    kickSearchOutboxDrain()
  }

  return toCompanyDetail(newCompany)
}

export const PUT = kunRoute.put({
  auth: 'user',
  capability: 'company.manage',
  input: updateCompanySchema,
  handler: ({ input }) => rewriteCompany(input)
})

const createCompany = async (
  input: z.infer<typeof createCompanySchema>,
  uid: number
) => {
  const {
    name,
    primary_language,
    introduction = '',
    alias = [],
    official_website = [],
    parent_brand = []
  } = input

  const conflict = await findTermConflict(prisma, companyTerms, {
    name,
    alias
  })
  if (conflict) {
    return conflict
  }

  try {
    const newCompany = await prisma.orm.public.game_company
      .select('id', 'name', 'count', 'alias')
      .create({
        user_id: uid,
        name,
        introduction,
        alias,
        primary_language,
        official_website,
        parent_brand
      })
    await invalidateCompanyListCache()

    return toTermItem(newCompany)
  } catch (error) {
    // name 唯一索引兜底并发创建
    if (kunViolationOf(error) === 'unique') {
      return '这个会社已经存在了'
    }
    throw error
  }
}

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'company.manage',
  input: createCompanySchema,
  handler: ({ input, actor }) => createCompany(input, actor.uid)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'company.manage',
  input: getCompanyByIdSchema,
  handler: async ({ input }) => {
    // 索引文档内嵌会社名与 companyIds，FK Cascade 会随删除清掉关系行，因此关联
    // game 必须在删除前读取；删除与入队原子提交，消费者按 DB 最新状态重建文档
    let gameIds: number[] | string
    try {
      gameIds = await kunTx('company.delete', async (ctx) => {
        const { tx } = ctx
        const relations = await tx.orm.public.game_company_relation
          .where({ company_id: input.companyId })
          .select('game_id')
          .all()
        kunExisting(
          await tx.orm.public.game_company
            .where({ id: input.companyId })
            .select('id')
            .deleteFirst()
        )
        const ids = relations.map((relation) => relation.game_id)
        await enqueueSearchOutboxBatch(tx, ids)
        recordKunChanges(ctx, [
          { kind: 'taxonomyDeleted', taxonomy: 'company', gameIds: ids }
        ])
        return ids
      })
    } catch {
      return '未找到对应的会社'
    }
    if (typeof gameIds === 'string') {
      return gameIds
    }
    await invalidateCompanyListCache()
    if (gameIds.length > 0) {
      kickSearchOutboxDrain()
    }

    return {}
  }
})
