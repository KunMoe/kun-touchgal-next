import { kunRoute } from '~/app/api/utils/kunRoute'
import { disableEmailNoticeSchema } from '~/validations/auth'
import { disableEmailNoticeByToken } from '../_disable'

// 凭邮件里的退订令牌退订, 不需要登录
export const POST = kunRoute.post({
  auth: 'public',
  input: disableEmailNoticeSchema,
  handler: ({ input }) => disableEmailNoticeByToken(input.uid, input.token)
})
