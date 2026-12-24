import * as z from 'zod'
import { kunId } from '~/validations/primitives'
import { NextResponse } from 'next/server'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunLog } from '~/lib/log.server'
import {
  gameResourceCreateSchema,
  gameResourceUpdateSchema
} from '~/validations/game'
import { getGameResource } from './get'
import { createGameResource } from './create'
import { updateGameResource } from './update'
import { deleteResource } from './delete'
import { prisma } from '~/prisma/index'
import { acquireKvLock, releaseKvLock } from '~/lib/redis'
import { canPublishResource } from '~/constants/permission'
import { POINT_GATE_MESSAGE } from '~/constants/points'
import { RESOURCE_STATUS } from '~/constants/contentStatus'

const gameIdSchema = z.object({
  gameId: kunId('游戏 ID')
})

const resourceIdSchema = z.object({
  resourceId: kunId('资源 ID')
})

export const GET = kunRoute.get({
  auth: 'optional',
  input: gameIdSchema,
  handler: ({ input, actor }) => getGameResource(input, actor)
})

export const POST = kunRoute.post({
  auth: 'user',
  input: gameResourceCreateSchema,
  handler: async ({ input, actor: payload }) => {
    const user = await prisma.orm.public.user
      .where({ id: payload.uid })
      .select('moemoepoint')
      .first()
    if (!user) {
      return NextResponse.json('未找到该用户')
    }
    // 与上传初始化 (upload/init) 是同一条门槛; 豁免按会话里的角色判, 萌萌点取库里的
    if (
      !canPublishResource({
        uid: payload.uid,
        role: payload.role,
        moemoepoint: user.moemoepoint
      })
    ) {
      return NextResponse.json(POINT_GATE_MESSAGE.publishResource)
    }

    const lockKey = `lock:game:resource:create:${payload.uid}`
    let lockToken: string | null = null

    try {
      lockToken = await acquireKvLock(lockKey, 300)
    } catch (error) {
      kunLog(
        'lock.failed',
        { lock: 'game.resource.create', op: 'acquire' },
        error
      )
      return NextResponse.json('资源提交服务暂时不可用, 请稍后重试')
    }

    if (!lockToken) {
      return NextResponse.json('资源正在提交中, 请勿重复点击')
    }

    try {
      // 待初审检查必须在按用户的提交锁内执行: 与 createGameResource 里的首次资源计数、
      // 落库同处一个互斥域, 避免并发请求凭锁前旧快照在首资源 status=2 提交后越过初审闸门
      const resource = await prisma.orm.public.game_resource
        .where({
          user_id: payload.uid,
          status: RESOURCE_STATUS.awaitingApproval
        })
        .select('id')
        .first()
      if (resource) {
        return NextResponse.json(
          '您有至少一个 Galgame 资源在待审核阶段, 请等待审核结束后再发布资源'
        )
      }

      const response = await createGameResource(input, payload)
      return NextResponse.json(response)
    } finally {
      try {
        await releaseKvLock(lockKey, lockToken)
      } catch (error) {
        kunLog(
          'lock.failed',
          { lock: 'game.resource.create', op: 'release' },
          error
        )
      }
    }
  }
})

export const PUT = kunRoute.put({
  auth: 'user',
  input: gameResourceUpdateSchema,
  handler: ({ input, actor }) => updateGameResource(input, actor, 'front')
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  input: resourceIdSchema,
  handler: ({ input, actor }) => deleteResource(input, actor)
})
