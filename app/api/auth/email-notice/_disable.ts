import { prisma } from '~/prisma/index'
import { invalidateUserSession } from '~/server/auth/sessionCache'
import { verifyUnsubscribeToken } from '~/server/mail/unsubscribeToken'

// 凭退订令牌关掉这个用户的邮件通知。退订页的按钮 (disable) 与邮箱服务商的一键退订 (one-click)
// 共用; 失败时返回文案
export const disableEmailNoticeByToken = async (
  uid: number,
  token: string
): Promise<{} | string> => {
  if (!verifyUnsubscribeToken(uid, token)) {
    return '退订链接无效, 请您登录后在用户设置页面取消邮件订阅'
  }

  // 重复点击、账号已不存在都按成功处理: 结果都是不会再收到邮件
  const count = await prisma.orm.public.user
    .where({ id: uid })
    .updateAndCount({ enable_email_notice: false })
  if (count) {
    await invalidateUserSession(uid)
  }
  return {}
}
