import * as z from 'zod'
import { kunId, kunLimit, kunPage } from './primitives'

const conversationIdSchema = kunId('会话 ID')

// 会话 ID 从 URL 路径段 (string) 与页面 (number) 两个方向进来, 统一在此收口:
// 越过 int4 的数会被数据库拒收 (22003), 超过安全整数还会退化成浮点、写成科学计数法 (22P02),
// 都必须在触达 prisma 之前截住
export const parseConversationId = (id: string | number): number | string => {
  const result = conversationIdSchema.safeParse(id)
  return result.success ? result.data : '无效的会话 ID'
}

export const createConversationSchema = z.object({
  targetUserId: kunId('用户 ID')
})

export const getConversationsSchema = z.object({
  page: kunPage(),
  limit: kunLimit(30)
})

export const getConversationMessagesSchema = z.object({
  page: kunPage(),
  limit: kunLimit(50)
})

export const sendPrivateMessageSchema = z.object({
  content: z
    .string()
    .min(1, { message: '消息内容不能为空' })
    .max(2000, { message: '消息内容最多 2000 个字符' })
})

export const updatePrivateMessageSchema = z.object({
  messageId: kunId('消息 ID'),
  content: z
    .string()
    .min(1, { message: '消息内容不能为空' })
    .max(2000, { message: '消息内容最多 2000 个字符' })
})

export const deletePrivateMessageSchema = z.object({
  messageId: kunId('消息 ID')
})
