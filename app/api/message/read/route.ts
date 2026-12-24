import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunSql } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { clearReadMessageSchema } from '~/validations/message'
import { getUnreadMessageStatus } from '../unread/service'
import { invalidateUnread } from '~/server/message/unread/cache'
import { isPrismaTransactionConflict } from '~/server/db/txErrors'

const MESSAGE_BATCH_SIZE = 5000

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

const withDeadlockRetry = async <T>(
  action: () => Promise<T>,
  maxRetries = 2
): Promise<T> => {
  let attempt = 0

  while (true) {
    try {
      return await action()
    } catch (error) {
      if (!isPrismaTransactionConflict(error) || attempt >= maxRetries) {
        throw error
      }

      attempt += 1
      await sleep(100 * attempt)
    }
  }
}

const processMessageInBatches = async (handler: () => Promise<number>) => {
  while (true) {
    const affectedCount = await withDeadlockRetry(handler)

    if (!affectedCount) {
      return
    }
  }
}

const readMessage = async (uid: number) => {
  await processMessageInBatches(async () => {
    const [batch] = await prisma.query(
      kunSql`
        WITH target AS (
          SELECT id
          FROM user_message
          WHERE recipient_id = ${uid}
            AND status = 0
          ORDER BY id
          LIMIT ${MESSAGE_BATCH_SIZE}
          FOR UPDATE SKIP LOCKED
        ),
        updated AS (
          UPDATE user_message AS um
          SET status = 1,
              updated = now() AT TIME ZONE 'UTC'
          FROM target
          WHERE um.id = target.id
          RETURNING 1
        )
        SELECT COUNT(*)::int AS count
        FROM updated`
        .returnsRow({ count: 'pg/int4@1' })
        .build()
    )

    return batch?.count ?? 0
  })

  return {}
}

const clearReadMessage = async (uid: number, type: string) => {
  // 不给类型就清空全部已读
  const ofType = type
    ? kunSql`type = ${type}`.returns('pg/bool@1')
    : kunSql`TRUE`.returns('pg/bool@1')

  await processMessageInBatches(async () => {
    const [batch] = await prisma.query(
      kunSql`
        WITH target AS (
          SELECT id
          FROM user_message
          WHERE recipient_id = ${uid}
            AND status = 1
            AND ${ofType}
          ORDER BY id
          LIMIT ${MESSAGE_BATCH_SIZE}
          FOR UPDATE SKIP LOCKED
        ),
        deleted AS (
          DELETE FROM user_message AS um
          USING target
          WHERE um.id = target.id
          RETURNING 1
        )
        SELECT COUNT(*)::int AS count
        FROM deleted`
        .returnsRow({ count: 'pg/int4@1' })
        .build()
    )

    return batch?.count ?? 0
  })

  return {}
}

export const PUT = kunRoute.put({
  auth: 'user',
  handler: async ({ actor: payload }) => {
    await readMessage(payload.uid)
    await invalidateUnread(payload.uid)
    return getUnreadMessageStatus(payload.uid)
  }
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  input: clearReadMessageSchema,
  handler: async ({ input, actor: payload }) =>
    clearReadMessage(payload.uid, input.type)
})
