// 访客现在能不能申请成为创作者。/apply 页、GET /api/apply/status 与提交申请共用这一份判定
// (server/ticket/creatorApplication.ts 的 getCreatorEligibility)
export type CreatorEligibility =
  | { kind: 'guest' }
  | { kind: 'creator' }
  | { kind: 'pending'; applicationId: number; resourceCount: number }
  | { kind: 'eligible'; resourceCount: number }
  | { kind: 'insufficient'; resourceCount: number }
