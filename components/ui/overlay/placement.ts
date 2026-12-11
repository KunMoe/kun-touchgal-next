import type { Placement, PlacementAxis } from 'react-aria'

// 定位浮层的方位: 调用点照旧写 v2 的词汇 (bottom-end 等), 交给 react-aria 之前换成它的词汇
// (bottom end), 与 v2 的 toReactAriaPlacement 同一张表 (left-start 对应的是 left top)。
// 纯函数, 由 __tests__/placement.test.ts 逐项钉住
export type KunPlacement =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-start'
  | 'top-end'
  | 'bottom-start'
  | 'bottom-end'
  | 'left-start'
  | 'left-end'
  | 'right-start'
  | 'right-end'

const TO_ARIA: Record<KunPlacement, Placement> = {
  top: 'top',
  bottom: 'bottom',
  left: 'left',
  right: 'right',
  'top-start': 'top start',
  'top-end': 'top end',
  'bottom-start': 'bottom start',
  'bottom-end': 'bottom end',
  'left-start': 'left top',
  'left-end': 'left bottom',
  'right-start': 'right top',
  'right-end': 'right bottom'
}

export const toAriaPlacement = (placement: KunPlacement): Placement =>
  TO_ARIA[placement]

// 落地之后的方位 (翻转之后可能与要的不同) 只有轴 (top / bottom / left / right, 还没算出来时是 null)。
// v2 的两个派生:
// - 写在 data-placement 上、给表里箭头的 before: 类定位的 (getArrowPlacement): 落地的轴 + 要的对齐
// - 缩放的变换原点 (getShouldUseAxisPlacement + getTransformOrigins): 落地的轴与要的轴相同时取要的
//   整个方位 (保留对齐), 翻转了就只取落地的轴 (对齐回到居中); 轴是 center 时按 top 算
const alignOf = (placement: KunPlacement) => placement.split('-')[1]
const axisOf = (placement: KunPlacement) => placement.split('-')[0]

export const arrowPlacement = (
  axis: PlacementAxis | null,
  placement: KunPlacement
): string | undefined => {
  if (!axis) {
    return undefined
  }
  const align = alignOf(placement)
  return align ? `${axis}-${align}` : axis
}

const ORIGINS: Record<KunPlacement, [number?, number?]> = {
  top: [undefined, 1],
  bottom: [undefined, 0],
  left: [1, undefined],
  right: [0, undefined],
  'top-start': [0, 1],
  'top-end': [1, 1],
  'bottom-start': [0, 0],
  'bottom-end': [1, 0],
  'right-start': [0, 0],
  'right-end': [0, 1],
  'left-start': [1, 0],
  'left-end': [1, 1]
}

// v2 给 framer-motion 的是 originX / originY (0–1, 没给的是 0.5), 它写成 transform-origin 的百分比
export const transformOrigin = (
  axis: PlacementAxis | null,
  placement: KunPlacement
): string | undefined => {
  if (!axis) {
    return undefined
  }
  const used =
    axisOf(placement) === axis ? placement : axis === 'center' ? 'top' : axis
  const [x = 0.5, y = 0.5] = ORIGINS[used]
  return `${x * 100}% ${y * 100}%`
}
