import { defineScheduledJob } from '~/server/jobs/registry'
import { drainS3DeletionOutbox } from '~/server/storage/s3Outbox'

// 每轮最多连续消费这么久，留出余量给下一分钟的调度：积压 (删号、存储故障恢复之后) 连续排空，
// 而不是每分钟只处理一批
const OUTBOX_TASK_BUDGET_MS = 50_000

// drainS3DeletionOutbox 内部已持租约保证单一消费者，无需在此重复加锁。
export const s3DeletionOutboxJob = defineScheduledJob({
  name: 's3_deletion_outbox',
  schedule: '* * * * *',
  run: ({ signal }) =>
    drainS3DeletionOutbox({ budgetMs: OUTBOX_TASK_BUDGET_MS, signal })
})
