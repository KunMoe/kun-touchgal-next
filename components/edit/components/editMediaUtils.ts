// 建档与重写页媒体卡片共用的纯函数: 文件体积格式化、批量选图名额裁剪与配额状态计算

export const formatMediaBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B'
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`
  }
  const kb = bytes / 1024
  if (kb < 1024) {
    return `${Math.round(kb)} KB`
  }
  return `${(kb / 1024).toFixed(2)} MB`
}

export interface ScreenshotBatchPlan {
  acceptedCount: number
  droppedCount: number
}

// 批量选择或拖放多张图片时按当前剩余名额截断, 避免连弹多条超限错误提示
export const planScreenshotBatch = (
  incomingCount: number,
  occupiedCount: number,
  limit: number
): ScreenshotBatchPlan => {
  const safeIncoming = Math.max(0, Math.floor(incomingCount))
  const remaining = Math.max(0, limit - Math.max(0, Math.floor(occupiedCount)))
  const acceptedCount = Math.min(safeIncoming, remaining)
  return {
    acceptedCount,
    droppedCount: safeIncoming - acceptedCount
  }
}

export type QuotaTone = 'normal' | 'near' | 'full'

export const screenshotQuotaTone = (
  count: number,
  limit: number
): QuotaTone => {
  if (count >= limit) {
    return 'full'
  }
  if (count >= Math.ceil(limit * 0.85)) {
    return 'near'
  }
  return 'normal'
}
