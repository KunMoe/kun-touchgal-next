import { createHmac } from 'crypto'
import { kunServerEnv } from '~/config/env.server'
import { kunSql } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import type { KunTx } from '~/prisma/index'

const BACKUP_CODE_HASH_PREFIX = 'h1:'

type TwoFactorBackupCodeDB = Pick<KunTx, 'execute'>

export const isHashedTwoFactorBackupCode = (code: string) =>
  code.startsWith(BACKUP_CODE_HASH_PREFIX)

export const hashTwoFactorBackupCode = (code: string) =>
  `${BACKUP_CODE_HASH_PREFIX}${createHmac(
    'sha256',
    kunServerEnv.auth().twoFactorPepper
  )
    .update(code)
    .digest('hex')}`

// 只看在不在, 不消费。存量里有明文也有哈希, 与下面消费语句认的两种形态一致
export const matchesTwoFactorBackupCode = (stored: string[], code: string) =>
  stored.includes(code) || stored.includes(hashTwoFactorBackupCode(code))

export const consumeTwoFactorBackupCode = async (
  uid: number,
  token: string,
  db: TwoFactorBackupCodeDB = prisma
) => {
  const hashedToken = hashTwoFactorBackupCode(token)
  const { affectedRows } = await db.execute(
    kunSql`
      UPDATE "user"
      SET two_factor_backup = array_remove(
        array_remove(two_factor_backup, ${token}),
        ${hashedToken}
      )
      WHERE id = ${uid}
        AND enable_2fa = true
        AND (
          ${token} = ANY(two_factor_backup)
          OR ${hashedToken} = ANY(two_factor_backup)
        )`
      .affectedCount()
      .build()
  )
  return affectedRows === 1
}
