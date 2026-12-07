// 工单 (prisma/schema/ticket.prisma) 的状态取值与展示文案

export type CreatorApplicationStatus = 'pending' | 'approved' | 'declined'

export const CREATOR_APPLICATION_STATUS_MAP: Record<
  CreatorApplicationStatus,
  string
> = {
  pending: '待处理',
  approved: '已通过',
  declined: '已拒绝'
}

export type FeedbackStatus = 'open' | 'handled'

// 申请成为创作者要发布的资源数。数的是名下的全部资源, 不看资源的状态
export const CREATOR_APPLY_MIN_RESOURCES = 3
