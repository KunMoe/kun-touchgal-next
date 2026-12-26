import { or } from '@prisma/orm-postgres/orm-client'
import { kunBigint, kunSql, kunTextArray } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import type { KunTx } from '~/prisma/index'
import { kunS3PublicUrl } from '~/config/env.public'
import { deleteFileFromS3, deleteFilesFromS3 } from '~/lib/s3'
import { kunLog } from '~/lib/log.server'
import {
  CF_PURGE_MAX_FILES,
  purgeCloudflareCache
} from '~/server/cdn/purgeCloudflareCache'
import { withJobLease, type JobLease } from '~/server/jobs/lease'
import { imageUrlOfKey } from './imageObjects'
import { isS3ObjectReferenced } from './references'

// 一批合成一个 DeleteObjects 请求 (协议上限 1000 个 key)
const OUTBOX_DRAIN_BATCH_SIZE = 200
const OUTBOX_LOCK_KEY = 's3:deletion:outbox:lock'

// 删除写出箱入队：把待删除的 S3 key 持久化到出箱。client 传业务行删除所在事务的 tx，
// 使入队与删除原子提交——提交后即便进程崩溃，删除意图也已落库，由 worker 兜底删除，
// 关闭原「提交后 Promise.all 删 S3、崩溃即丢失内存中 key」的不可恢复窗口。
// 同 key 重复入队合并为一行，并从 seq 列的全局序列取新值 (新插入由列默认值取)：消费者按
// (s3_key, seq) 删行，处理期间到达的入队不会被这一轮的删行带走 (见 drain 的注释)。updated
// 是 @updatedAt (应用层维护，原生 SQL 必须显式赋值)，时间写 UTC 墙钟与 Prisma 一致；
// 形状照抄 enqueueSearchOutboxBatch。
// delayMs: 这么久之后才可以删 (not_before), 不传即立即。同一 key 重复入队取更早的时刻、立即优先:
// 合并只会让删除提前, 不会推迟一个已经要求立即删除的对象。时刻在库里按 UTC 墙钟算, 不传 JS Date
export const enqueueS3Deletion = async (
  client: KunTx,
  keys: string[],
  options: { delayMs?: number } = {}
) => {
  if (keys.length === 0) {
    return
  }
  // 去重防同语句二次命中同行（21000 直接炸事务）；排序统一锁序，与并发入队互不死锁
  const uniqueKeys = [...new Set(keys)].sort()
  const delayMs = options.delayMs ?? null
  await client.execute(
    kunSql`
      INSERT INTO s3_deletion_outbox (s3_key, not_before, created, updated)
      SELECT unnest(${kunTextArray(uniqueKeys)}),
        (now() AT TIME ZONE 'UTC')
          + ${kunBigint(delayMs)}::bigint * interval '1 millisecond',
        now() AT TIME ZONE 'UTC', now() AT TIME ZONE 'UTC'
      ON CONFLICT (s3_key) DO UPDATE
        SET seq = nextval(pg_get_serial_sequence('s3_deletion_outbox', 'seq')),
          not_before = CASE
            WHEN s3_deletion_outbox.not_before IS NULL
              OR EXCLUDED.not_before IS NULL THEN NULL
            ELSE LEAST(s3_deletion_outbox.not_before, EXCLUDED.not_before)
          END,
          updated = now() AT TIME ZONE 'UTC'`
      .affectedCount()
      .build()
  )
}

interface OutboxRow {
  s3_key: string
  seq: bigint
}

type RowOutcome = 'deleted' | 'referenced' | 'failed'

const removeOutboxRow = (row: OutboxRow) =>
  prisma.orm.public.s3_deletion_outbox
    .where({ s3_key: row.s3_key, seq: row.seq })
    .deleteAndCount()

// 清掉已删对象在 CDN 上的副本: 对象存储的公开域名会把压缩包与图片缓存几十天, 不清的话拿着旧直链的
// 人照样下载得到。只在对象删掉之后调: 反过来的话, 清完到删掉之间的请求会把它重新缓存。
// 资源与图片在同一个桶里, 两个公开地址都取得到同一个对象 (生产上是同一个域名, 去重后只清一次)。
// 不抛错, 失败只记日志、不留出箱行: Cloudflare 配错或故障时出箱照样要排空
const purgeDeletedObjects = async (keys: string[]) => {
  const urls = [
    ...new Set(
      keys.flatMap((key) => [`${kunS3PublicUrl()}/${key}`, imageUrlOfKey(key)])
    )
  ]
  for (let i = 0; i < urls.length; i += CF_PURGE_MAX_FILES) {
    const files = urls.slice(i, i + CF_PURGE_MAX_FILES)
    await purgeCloudflareCache(files).catch((error) =>
      kunLog(
        'cdn.purge_failed',
        { via: 's3_outbox', files: files.length },
        error
      )
    )
  }
}

const applyOutboxRow = async (row: OutboxRow): Promise<RowOutcome> => {
  try {
    const referenced = await isS3ObjectReferenced(prisma, row.s3_key)
    if (referenced) {
      // 历史共享对象 (重复提交留下的同 key 资源)、重复提交的同一 link id、提交响应
      // 丢失后的 abandon、commit 结果不确定时回收的封面新版本都会走到这里
      kunLog('s3.outbox_row_skipped', { key: row.s3_key })
    } else {
      await deleteFileFromS3(row.s3_key)
      await purgeDeletedObjects([row.s3_key])
    }
    await removeOutboxRow(row)
    return referenced ? 'referenced' : 'deleted'
  } catch (error) {
    // 失败不删行、累加 attempts 待下一轮重试。更新会隐式刷新 @updatedAt，
    // 使失败行在 orderBy(updated asc) 中沉到队尾——反复失败的行不会卡队头阻塞新
    // 入队行 (search_outbox 被拒时同样记 attempts 并顺带沉底，另有退避与隔离；此处
    // 只累加次数，得到「最久未重试优先」的沉底调度，无饥饿)
    await prisma.orm.public.s3_deletion_outbox
      .where({ s3_key: row.s3_key })
      .updateAndCount((entry, { fns }) => ({
        attempts: fns.add(entry.attempts, 1)
      }))
      .catch(() => undefined)
    kunLog('s3.outbox_row_failed', { key: row.s3_key }, error)
    return 'failed'
  }
}

// 把一批里已无引用的对象合成一个 DeleteObjects 请求，返回没有了结的行，交给 applyOutboxRow
// 逐行处理。这里只了结「应答写明已删、出箱行也删掉了」的行：仍被引用的、判定抛错的、单个 key 没
// 删成的、整个请求失败 (含存储不收 DeleteObjects) 的都原样返回，跳过、归因与记账只在逐行那一处做；
// 重复判定与重复删除都是幂等的。
// 只合并对存储的请求 (一次往返几十到上百毫秒)，判定与删行仍逐行 (库内每条不到 1 毫秒)。删行尤其
// 不要合成一条语句：enqueueS3Deletion 在业务事务里按 key 升序锁出箱行，一条 DELETE 锁多行的先后
// 不受控，两边会互锁 (40P01)，被选中的可能是业务事务；逐行删任一时刻只持有一个行锁
const deleteBatch = async (
  rows: OutboxRow[],
  lease: JobLease
): Promise<OutboxRow[]> => {
  const candidates: OutboxRow[] = []
  try {
    for (const row of rows) {
      if (lease.signal.aborted) {
        return rows
      }
      if (!(await isS3ObjectReferenced(prisma, row.s3_key))) {
        candidates.push(row)
      }
    }
  } catch {
    return rows
  }
  if (candidates.length < 2) {
    return rows
  }

  let deleted: Set<string>
  try {
    const result = await deleteFilesFromS3(candidates.map((row) => row.s3_key))
    deleted = result.deleted
    const missed = candidates.filter((row) => !deleted.has(row.s3_key)).length
    if (missed > 0) {
      kunLog('s3.outbox_batch_fallback', {
        rows: missed,
        codes: result.errorCodes.join(',')
      })
    }
  } catch (error) {
    kunLog('s3.outbox_batch_fallback', { rows: candidates.length }, error)
    return rows
  } finally {
    lease.progress()
  }

  // 清 CDN 排在删行之前：进程在这之间被杀，行还在，下一轮连同清 CDN 一起重做
  if (deleted.size > 0) {
    await purgeDeletedObjects([...deleted])
  }

  // 对象已经删掉，不看 signal：把这几行删完，免得下一轮重做。删不掉的行留给逐行处理
  const settled = new Set<OutboxRow>()
  for (const row of candidates) {
    if (deleted.has(row.s3_key)) {
      await removeOutboxRow(row).then(
        () => settled.add(row),
        () => undefined
      )
    }
  }
  return rows.filter((row) => !settled.has(row))
}

// 单一消费者：加锁保证任意时刻只有一个 drain 在跑（即时 kick 与定时任务共用同锁）。
// 出箱的一行是删除候选：先向数据库确认对象已无引用 (isS3ObjectReferenced) 才删对象
// （幂等）；仍被引用就不删对象，只删这一行。两种情况都按 (s3_key, seq) 删行：判定之后若有
// 事务删掉最后一个持有者并重新入队，seq 已变，这一行留到下一轮重判；只按 s3_key 删的话，
// 那次入队被合并吞掉，对象再无引用也再无出箱行，成为永久孤儿。删行若撞上那个事务未提交的
// 行锁，会等它提交后按新 seq 重新判定，同样不命中。
// 点查不加锁：引用集合只会原子地「非空 → 非空」或「非空 → 空」(写入不变量见 references.ts)，
// 所以一批先判完再一起删，与逐行判一个删一个等价。
// 两个 drain 并发 (锁键被逐出、心跳发现之前) 时各自点查、幂等删除、CAS 删行：seq 取自全局序列、
// 永不重复，一个 drain 删掉行之后重新插入的行不会被另一个按旧读数删掉。
// 删除失败累加 attempts 并滞留，等下一轮重试——至少一次投递。
// 不传 budgetMs 只跑一批；传了就在预算内连续取批直到取完，预算在每批之后检查。有行失败的那一批
// 之后不再取：失败的行没有退避时刻，接着取会在同一轮里反复重试它们。
// 租约丢失或 signal 中止 (cron 进程关停) 时在下一批、下一行之前停下，剩下的行等下一轮。
// 抢不到锁 (另一个 drain 正在跑) 返回 undefined
export const drainS3DeletionOutbox = async ({
  budgetMs = 0,
  signal
}: { budgetMs?: number; signal?: AbortSignal } = {}) => {
  const deadline = Date.now() + budgetMs
  const result = await withJobLease(
    { name: 's3DeletionOutboxDrain', key: OUTBOX_LOCK_KEY, signal },
    async (lease) => {
      let deleted = 0
      let skippedReferenced = 0
      for (;;) {
        // 还没到时刻的行 (宽限期里的旧封面版本) 留在出箱里, 不占这一轮的名额
        const now = new Date()
        const rows = await prisma.orm.public.s3_deletion_outbox
          .where((entry) =>
            or(entry.not_before.isNull(), entry.not_before.lte(now))
          )
          .select('s3_key', 'seq')
          .orderBy((entry) => entry.updated.asc())
          .limit(OUTBOX_DRAIN_BATCH_SIZE)
          .all()

        const pending = rows.length > 1 ? await deleteBatch(rows, lease) : rows
        deleted += rows.length - pending.length
        let failed = false
        for (const row of pending) {
          if (lease.signal.aborted) {
            break
          }
          const outcome = await applyOutboxRow(row)
          lease.progress()
          if (outcome === 'deleted') {
            deleted++
          } else if (outcome === 'referenced') {
            skippedReferenced++
          } else {
            failed = true
          }
        }

        if (
          failed ||
          lease.signal.aborted ||
          rows.length < OUTBOX_DRAIN_BATCH_SIZE ||
          Date.now() >= deadline
        ) {
          return { deleted, skippedReferenced }
        }
      }
    }
  )
  return result.ran ? result.value : undefined
}

// 即时消费：入队后立刻尝试 drain 一次，保持近实时删除；抢不到锁则由定时任务兜底。
export const kickS3DeletionDrain = () => {
  void drainS3DeletionOutbox().catch((error) => {
    kunLog('s3.drain_failed', {}, error)
  })
}
