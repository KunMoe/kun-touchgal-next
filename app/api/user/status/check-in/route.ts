import { kunRoute } from '~/app/api/utils/kunRoute'
import { invalidateUserSession } from '~/server/auth/sessionCache'
import { kunTx } from '~/server/db/tx'
import { claimCheckIn } from '~/server/points/account'

// verifyHeaderCookie 已在 verifyAndLoadUser 里拦掉不存在/封禁的用户, 故此处不再
// 重复查一次用户; 用户不存在时与已签到一样不会加分
const checkIn = async (uid: number) => {
  // 条件更新即 CAS, 后到者拿锁后看到 daily_check_in 已被翻成 1, 只有一条能加分。加分与它的
  // 流水在同一个事务里, 没领到的回滚 (本来也没有写入)。形状由 __tests__/route.sql.test.ts 守护
  // (不连库, 升级 Prisma 时随 pnpm test 复验), 库的重新求值由 __tests__/route.db.test.ts 在
  // 真库上守护
  const result = await kunTx('user.checkIn', async ({ tx, fail }) => {
    const { claimed, amount } = await claimCheckIn(tx, uid)
    if (!claimed) {
      fail('您今天已经签到过了')
    }
    return { randomMoemoepoints: amount }
  })
  if (typeof result === 'string') {
    return result
  }

  await invalidateUserSession(uid)

  return result
}

export const POST = kunRoute.post({
  auth: 'user',
  handler: async ({ actor: payload }) => checkIn(payload.uid)
})
