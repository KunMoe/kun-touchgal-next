import { kunRoute } from '~/app/api/utils/kunRoute'
import { userUidSchema } from '~/validations/user'
import { previewAccountDeletion } from '~/server/account/purgeCounts'

// 删号弹窗在确认之前取一次: 该用户名下要先清除的内容各有多少。只读, 不留痕
export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  input: userUidSchema,
  handler: ({ input }) => previewAccountDeletion(input.uid)
})
