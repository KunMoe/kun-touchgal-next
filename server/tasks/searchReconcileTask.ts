import { kunLog } from '~/lib/log.server'
import { getMeiliClient } from '~/lib/meilisearch'
import { defineScheduledJob } from '~/server/jobs/registry'
import { reconcileSearchIndex } from '~/server/search/reconcile'

export const searchReconcileJob = defineScheduledJob({
  name: 'search_reconcile',
  schedule: '0 5 * * *',
  lease: { key: 'search:reconcile:lock' },
  run: async ({ signal, progress }) => {
    if (!getMeiliClient()) {
      return
    }
    // 只检测、只入箱，写入由出箱的 drain 完成 (cron 每分钟一轮)
    const result = await reconcileSearchIndex({ signal, progress })
    kunLog('search.reconcile_finished', {
      total: result.total,
      missing: result.missing,
      extra: result.extra,
      stale: result.stale
    })
  }
})
