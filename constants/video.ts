// 视频点击占位中间的播放键。照着播放器开播前的样子画 (Video.js Neutral 皮肤居中的那一枚: 同一个
// 图形, 大小相近), 换成播放器时不跳眼。纯黑底上皮肤那层半透明的黑看不见, 改用半透明的白。
// 画它的有两处, 都取这里: 简介里的 ::kun-video (server/render/remarkKunVideo.ts, 那是渲染产物的
// 一部分, 改这里的任何一个值都要递增 introduction profile 的版本) 与作品页的「PV鉴赏」模块
// (components/game/introduction/Pv.tsx)

export const KUN_VIDEO_PLAY_BADGE_CLASS =
  'flex size-14 items-center justify-center rounded-full bg-white/15 transition-colors group-hover:bg-white/25'

// 三角形的形心在它包围盒中心的左边 (18 格里 x ≈ 7.97, 画布中心是 9): 按包围盒摆在圆里, 重心
// 偏左。viewBox 从 -1 起, 图形整体右移 1 格, 形心落在圆心上
export const KUN_VIDEO_PLAY_ICON = {
  size: 28,
  viewBox: '-1 0 18 18',
  path: 'm13.473 10.476-6.845 4.256a1.697 1.697 0 0 1-2.364-.547 1.77 1.77 0 0 1-.264-.93v-8.51C4 3.78 4.768 3 5.714 3c.324 0 .64.093.914.268l6.845 4.255a1.763 1.763 0 0 1 0 2.953'
} as const
