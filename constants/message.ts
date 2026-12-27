export const MESSAGE_TYPE = [
  'apply',
  'system',
  'pm',
  'like',
  'favorite',
  'comment',
  'follow',
  'pr',
  'feedback',
  'report',
  'mention',
  ''
] as const

// user_message.status
export const MESSAGE_STATUS = { unread: 0, read: 1 } as const

// 切回页面时补取的最短间隔 (hooks/useKunRefreshOnVisible.ts): 未读红点与通知页, 私聊页与会话列表
export const MESSAGE_REFRESH_INTERVAL_MS = 60_000
export const CHAT_REFRESH_INTERVAL_MS = 10_000

export const MESSAGE_TYPE_MAP: Record<string, string> = {
  apply: '申请',
  system: '系统',
  pm: '私聊',
  like: '点赞',
  favorite: '收藏',
  comment: '评论',
  follow: '关注',
  pr: '更新请求',
  feedback: '反馈',
  report: '举报',
  mention: '提到了您'
}
