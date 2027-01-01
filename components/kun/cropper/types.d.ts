export interface KunAspect {
  x: number
  y: number
}

// 选框的比例: 固定比例 (封面), 或不限比例 (游戏截图, 选框初始是整张图)
export type KunCropAspect = KunAspect | 'free'
