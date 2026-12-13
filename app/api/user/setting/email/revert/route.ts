import { kunRoute } from '~/app/api/utils/kunRoute'
import { KUN_BODY_BUDGET } from '~/constants/bodyBudget'
import { kunBodyFormData, kunBodyJson, kunReadBody } from '~/lib/http/readBody'
import { kunLog } from '~/lib/log.server'
import { finishKunSecurityEvent } from '~/server/auth/securityEvents'
import {
  findRevertibleEmailChange,
  revertEmailChange
} from '~/server/auth/emailChange'
import type { NextRequest } from 'next/server'
import type { EmailChangeRevert } from '~/server/auth/emailChange'
import {
  createEmailChangeRevertConfirmResponse,
  createEmailChangeRevertResponse
} from '../_emailChange'

const invalidLink = () =>
  createEmailChangeRevertResponse(
    '撤销链接无效',
    '链接缺少必要的撤销令牌。',
    400
  )

const expiredLink = () =>
  createEmailChangeRevertResponse(
    '撤销链接已失效',
    '该链接不存在、已经使用过, 或已超过 24 小时有效期。',
    400
  )

// 旧邮箱在这期间被别的账号占用了: 重试没有用, 只能找管理员
const oldEmailTaken = () =>
  createEmailChangeRevertResponse(
    '撤销失败',
    '无法恢复旧邮箱: 它已被其他账户使用, 请联系管理员处理。',
    500
  )

// 其它失败不消耗链接, 可以重试
const revertFailed = () =>
  createEmailChangeRevertResponse(
    '撤销失败',
    '暂时无法恢复旧邮箱, 请稍后重新打开邮件里的撤销链接。',
    500
  )

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === 'P2002'

// 请求体只有一个令牌; 超出预算与读不出来的同样当作没带令牌
const getTokenFromBody = async (req: NextRequest) => {
  const read = await kunReadBody(req, KUN_BODY_BUDGET.tiny)
  if (!read.ok) {
    return ''
  }
  const contentType = req.headers.get('content-type') || ''

  if (contentType.includes('application/json')) {
    const body = kunBodyJson(read.bytes) as { token?: unknown } | null
    return typeof body?.token === 'string' ? body.token.trim() : ''
  }

  const formData = await kunBodyFormData(read.bytes, contentType)
  const token = formData?.get('token')
  return typeof token === 'string' ? token.trim() : ''
}

const showRevertConfirm = async (req: NextRequest) => {
  const token = new URL(req.url).searchParams.get('token')?.trim() || ''
  if (!token) {
    return invalidLink()
  }

  const change = await findRevertibleEmailChange(token)
  if (!change) {
    return expiredLink()
  }
  return createEmailChangeRevertConfirmResponse(token, change.oldEmail)
}

const revert = async (req: NextRequest) => {
  const token = await getTokenFromBody(req)
  if (!token) {
    return invalidLink()
  }

  let result: EmailChangeRevert
  try {
    result = await revertEmailChange(token)
  } catch (error) {
    return isUniqueViolation(error) ? oldEmailTaken() : revertFailed()
  }

  if (result.status === 'not-found') {
    return expiredLink()
  }
  if (result.status !== 'reverted') {
    return createEmailChangeRevertResponse(
      '无需撤销',
      '账户邮箱当前不是这次变更后的邮箱, 可能已由管理员修改。如有疑问请联系管理员。',
      400
    )
  }

  // 邮箱已经改回来了。把这个账号的全部会话登出: 改走邮箱的人手里多半还握着一个
  try {
    await finishKunSecurityEvent(result.uid, 'email-reverted')
  } catch (error) {
    kunLog(
      'auth.session_revoke_failed',
      { reason: 'email_reverted', uid: result.uid },
      error
    )
    return createEmailChangeRevertResponse(
      '邮箱已恢复',
      `账户邮箱已恢复为 ${result.oldEmail}, 但登出该账户的现有登录会话时出错。请立即修改密码 (修改密码会登出全部会话) 并检查 2FA 设置。`
    )
  }

  return createEmailChangeRevertResponse(
    '邮箱已恢复',
    `账户邮箱已恢复为 ${result.oldEmail}, 该账户的全部登录会话已被登出。建议您立即修改密码并检查 2FA 设置。`
  )
}

// 凭邮件里的一次性撤销令牌, 不需要登录 (旧邮箱的持有者多半已经登不上这个账号)
export const GET = kunRoute.get({
  auth: 'public',
  handler: ({ req }) => showRevertConfirm(req)
})

export const POST = kunRoute.post({
  auth: 'public',
  handler: ({ req }) => revert(req)
})
