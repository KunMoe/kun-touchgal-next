import { or } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma/index'
import { kunLog } from '~/lib/log.server'
import { invalidateAllUserSessions } from '~/server/auth/sessionCache'
import { kunTx } from '~/server/db/tx'
import { defineScheduledJob } from '~/server/jobs/registry'
import { getKunSiteDayKey } from '~/utils/time'
import type { KunTx } from '~/prisma/index'

// user 的三列日计数 (签到、图片张数、上传量) 自己不带日期, 「它们属于哪一天」记在
// admin_setting 的这一行里: 值是最近一次清零所属的站点日 (utils/time.ts 的 getKunSiteDayKey,
// YYYYMMDD 的整数)。「今天清过没有」于是是库里的一条事实, 不再是「0 点那一拍有没有跑成」
export const DAILY_RESET_DAY_KEY = 'daily_reset_day'

const DAY_MS = 24 * 60 * 60 * 1000

// 不导出: 清零只发生在推进日戳的那个事务里 (下面的 runDailyResetIfDue), 单独调它等于绕过
// 「同一个站点日至多清零一次」
const resetDailyStats = async (tx: KunTx) => {
  // 只重写三列任一非 0 的行: 无 where 会把全表 (数十万行, 绝大多数本就为 0) 逐行重写,
  // 且更新会注入 @updatedAt, 让每个用户的 updated 都被推到每天 0 点.
  // 用 neq(0) 而非 gt(0), 以便历史或未来出现的负值也能被清零.
  const count = await tx.orm.public.user
    .where((user) =>
      or(
        user.daily_image_count.neq(0),
        user.daily_check_in.neq(0),
        user.daily_upload_size.neq(0)
      )
    )
    .updateAndCount({
      daily_image_count: 0,
      daily_check_in: 0,
      daily_upload_size: 0
    })
  return count
}

export type DailyResetOutcome = 'seeded' | 'not-due' | 'lost-race' | 'reset'

// 电平触发: 每一拍都问「日戳是不是今天」, 落后就补, 所以错过 0 点 (进程在重启、事件循环迟到、
// 这一拍里库报错) 只是晚一拍, 不会丢掉一整天; 也不依赖 Redis。
// 同一个站点日至多清零一次, 由库保证: 推进日戳是以读到的旧值为条件的更新, 它的 count 是 CAS
// (守卫平铺在这条 UPDATE 自己的 WHERE 里, 并发的另一个执行者排在行锁后面、拿到锁之后命中 0 行;
// 形状由 __tests__/resetDailyTask.sql.test.ts 钉住, 真库上的并发见 resetDailyTask.db.test.ts),
// 清零与它同一个事务: 清零失败则日戳不前进, 下一拍重来。
// 补跑的那次清零会把这个站点日 0 点到补跑之间的用量一并抹掉 (这期间签到过的人当天能再签一次):
// 只在停机跨过 0 点的日子出现, 窗口是停机时长加一拍
export const runDailyResetIfDue = async (
  now: number = Date.now()
): Promise<DailyResetOutcome> => {
  const day = getKunSiteDayKey(now)
  const row = await prisma.orm.public.admin_setting
    .where({ key: DAILY_RESET_DAY_KEY })
    .select('value')
    .first()
  const stored = row?.value

  // 日戳用不了的时候只记下今天, 不清零:
  // - 还没有这一行: 这套机制第一次运行, 旧的 0 点作业今天已经清过, 再清一次等于白送一轮额度与签到
  // - 值不是整数 (手工改成了日期字符串之类), 或比明天还新 (时钟向前跳了几天、其间清过一次又调
  //   回来; 手工改错了位数): 留着它, 每一拍都会判成「还没到」, 直到那一天为止都不清, 而且没有
  //   任何动静。改回今天最多少清今天这一次, 明天起恢复; 原值随一条 warn 记下来
  if (
    typeof stored !== 'number' ||
    !Number.isInteger(stored) ||
    stored > getKunSiteDayKey(now + DAY_MS)
  ) {
    await prisma.orm.public.admin_setting.upsert({
      create: { key: DAILY_RESET_DAY_KEY, value: day },
      update: { value: day },
      conflictOn: ['key']
    })
    if (row) {
      kunLog('job.daily_reset_stamp', {
        problem: Number.isInteger(stored) ? 'future' : 'invalid',
        day,
        stored: JSON.stringify(stored)
      })
    } else {
      kunLog('job.daily_reset', { outcome: 'seeded', day })
    }
    return 'seeded'
  }

  // 用 >= 不用 !==: 日戳是明天 (时钟向前跳过 0 点时清过一次, 又调了回来) 时不能再清一次。
  // 代价是真到了明天不会再清 (日戳说那一天已经清过), 这两天的用量算在一起: 记一条 warn
  if (stored >= day) {
    if (stored > day) {
      kunLog('job.daily_reset_stamp', {
        problem: 'ahead',
        day,
        stored: String(stored)
      })
    }
    return 'not-due'
  }

  const result = await kunTx(
    'job.resetDaily',
    async ({ tx, afterCommit }) => {
      const claimed = await tx.orm.public.admin_setting
        .where({ key: DAILY_RESET_DAY_KEY })
        .where((setting) => setting.value.eq(stored))
        .updateAndCount({ value: day })
      if (claimed === 0) {
        return { rows: null }
      }
      const rows = await resetDailyStats(tx)
      // 会话缓存里还是清零之前的额度与签到状态。失效失败不回头: 缓存条目自己 10 分钟过期
      afterCommit('sessions', () => invalidateAllUserSessions())
      return { rows }
    },
    // 清零要等在途请求手里的 user 行锁。等多久由库管: 生产的 postgresql.conf 设了 lock_timeout = 5s,
    // 一把锁等过 5 秒语句就被取消 (55P03); 没设它的库 (本地) 会一直等。这里的时限不打断正在等锁的
    // 语句, 只在语句返回之后的提交处生效。两种情形都是这一次整个回滚、下一拍重来。默认的 5 秒会让
    // 前后等了几把锁、合起来稍长一点的清零白做一遍
    { timeout: 60_000 }
  )
  // 回调里没有 fail, 走不到字符串结果
  if (typeof result === 'string') {
    throw new Error(result)
  }

  if (result.rows === null) {
    // 读到日戳之后、推进之前它被别人动了: 另一个 cron 进程先推进了, 或有人手工改了这一行
    kunLog('job.daily_reset', { outcome: 'lost-race', day, from: stored })
    return 'lost-race'
  }
  kunLog('job.daily_reset', {
    outcome: 'reset',
    day,
    from: stored,
    rows: result.rows
  })
  return 'reset'
}

// 每分钟一拍。不声明租约: 跨进程的「只清一次」已经由日戳的条件更新保证
export const resetDailyJob = defineScheduledJob({
  name: 'reset_daily',
  schedule: '* * * * *',
  run: () => runDailyResetIfDue()
})
