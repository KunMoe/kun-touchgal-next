'use client'

import dynamic from 'next/dynamic'

// 黑底由点击占位的外壳给, 这里只画转圈
const VideoLoadingPlaceholder = () => (
  <div className="absolute inset-0 flex items-center justify-center">
    <div className="size-10 animate-spin rounded-full border-2 border-white/30 border-t-white" />
  </div>
)

// 作品页上点了占位才挂载的播放器: 简介里的 ::kun-video (IntroductionTab.tsx) 与「PV鉴赏」模块
// (Pv.tsx) 共用这一个。播放器的分块取回来之前显示占位; 之后的缓冲、出错、被浏览器拦下的自动播放
// 都由播放器自己的界面表示
export const KunLazyVideoPlayer = dynamic(
  () =>
    import('~/components/kun/milkdown/plugins/components/video/KunVideoPlayer').then(
      (mod) => mod.KunVideoPlayer
    ),
  { ssr: false, loading: VideoLoadingPlaceholder }
)
