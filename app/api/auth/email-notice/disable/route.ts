import { prisma } from '~/prisma/index'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { disableEmailNoticeSchema } from '~/validations/auth'
import { invalidateUserSession } from '~/server/auth/sessionCache'
import { verifyUnsubscribeToken } from '~/server/mail/unsubscribeToken'

const disableByToken = async (uid: number, token: string) => {
  if (!verifyUnsubscribeToken(uid, token)) {
    return '退订链接无效, 请您登录后在用户设置页面取消邮件订阅'
  }

  // 重复点击、账号已不存在都按成功处理: 结果都是不会再收到邮件
  const { count } = await prisma.user.updateMany({
    where: { id: uid },
    data: { enable_email_notice: false }
  })
  if (count) {
    await invalidateUserSession(uid)
  }
  return {}
}

// 凭邮件里的退订令牌退订, 不需要登录
export const POST = kunRoute.post({
  auth: 'public',
  input: disableEmailNoticeSchema,
  handler: ({ input }) => disableByToken(input.uid, input.token)
})
