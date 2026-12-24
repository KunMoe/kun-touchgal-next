import { kunIntArray, kunSql, kunTextArray } from '~/prisma/builder'
import { prisma } from '~/prisma'
import {
  acknowledgeGameViewBuffer,
  acknowledgeGameViewBufferEntries,
  checkoutGameViewBuffer
} from '~/server/game/views/buffer'
import { defineScheduledJob } from '~/server/jobs/registry'

const FLUSH_BATCH_SIZE = 1000

// signal 中止 (关停、租约丢失) 时停在两批之间: 已落库的批已确认, 没落的留在缓冲里等下一轮。
// 租约丢失后不再落下一批, 是为了不与接手的进程重复计入同一批
export const flushGameViews = async (signal?: AbortSignal) => {
  const buffer = await checkoutGameViewBuffer()
  if (!buffer) {
    return
  }

  const validEntries = Object.entries(buffer.entries)
    .map(([uniqueId, countStr]) => [uniqueId, Number(countStr)] as const)
    .filter(([, count]) => Number.isFinite(count) && count > 0)

  if (validEntries.length === 0) {
    await acknowledgeGameViewBuffer(buffer.key)
    return
  }

  for (let i = 0; i < validEntries.length; i += FLUSH_BATCH_SIZE) {
    signal?.throwIfAborted()
    const batch = validEntries.slice(i, i + FLUSH_BATCH_SIZE)
    const uniqueIdList = batch.map(([uniqueId]) => uniqueId)
    const countList = batch.map(([, count]) => count)

    await prisma.execute(
      kunSql`
        UPDATE game
        SET view = game.view + buffered.count
        FROM unnest(${kunTextArray(uniqueIdList)}, ${kunIntArray(countList)})
          AS buffered (unique_id, count)
        WHERE game.unique_id = buffered.unique_id`
        .affectedCount()
        .build()
    )

    await acknowledgeGameViewBufferEntries(buffer.key, uniqueIdList)
  }

  await acknowledgeGameViewBuffer(buffer.key)
}

export const flushGameViewsJob = defineScheduledJob({
  name: 'flush_game_views',
  schedule: '*/2 * * * *',
  lease: { key: 'game:views:flush:lock' },
  run: ({ signal }) => flushGameViews(signal)
})
