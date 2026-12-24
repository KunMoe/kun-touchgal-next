'use client'

import { useEffect, useRef, useState } from 'react'
import { useContainer } from '@videojs/react'
import { createI18n } from '@videojs/react/i18n'
import {
  NeutralVideoSkin,
  Video,
  VideoPlayer,
  usePlayer
} from '@videojs/react/video'
import '@videojs/react/video/neutral-skin.css'
import '@videojs/react/i18n/locales/zh-CN/register'
import { useVideoPlayerStore } from '~/store/videoPlayerStore'

interface KunVideoPlayerProps {
  src: string
  // 由访客的一次点击 / 按键换上来的播放器 (简介里的点击占位): 直接起播, 并把键盘焦点接过来
  autoPlay?: boolean
}

// 皮肤 (Video.js 的 Neutral) 整个由包提供, 这里只用它公开的入口: 类名与 CSS 变量 (品牌色、字体在
// styles/video-player.css)、界面语言、播放器状态。皮肤内部的元素与类名随版本会变, 不要去选它们
//
// 界面文字: 不带 loader 的 createI18n 只用登记进包里的语言 (上面 zh-CN 的 register), 打包器不必给其余
// 五十多种语言各出一个分块; locale 写死, 不跟 <html lang> (zh-Hans 没有对应的包, 会落回英文)
const { I18nProvider } = createI18n()

// 只从文档里摘掉的 <video> 会把在途的下载读完, 去掉地址再 load() 才放得掉
const releaseVideo = (video: HTMLVideoElement) => {
  video.removeAttribute('src')
  video.load()
}

// 音量与静音跨播放器、跨页面记住 (store/videoPlayerStore.ts; Video.js 自己不存)。动作在 store 接上媒体
// 元素之前调用会抛错, 所以等 target 出现再恢复; 恢复之前不保存, 否则元素的初始值会先把记下的偏好盖掉
const KunVideoPreference = () => {
  const store = usePlayer()
  const volume = usePlayer((state) => state.volume)
  const muted = usePlayer((state) => state.muted)
  const [saved] = useState(() => useVideoPlayerStore.getState().preference)
  const restoredRef = useRef(false)

  useEffect(() => {
    if (restoredRef.current) {
      useVideoPlayerStore.getState().setPreference({ volume, muted })
    }
  }, [volume, muted])

  useEffect(() => {
    const restore = () => {
      if (!store.target) {
        return false
      }
      // setVolume 在音量大于 0 时会取消静音, 静音放在它之后恢复
      store.setVolume(saved.volume)
      if (saved.muted) {
        store.setMuted(true)
      }
      restoredRef.current = true
      return true
    }
    if (restore()) {
      return
    }

    const unsubscribe = store.subscribe(() => {
      if (restore()) {
        unsubscribe()
      }
    })
    return unsubscribe
  }, [store, saved])

  return null
}

// 快捷键 (空格、方向键、f、m…) 只在焦点位于播放器之内时生效。点击占位被换成播放器之后, 焦点还留在
// 占位的外壳上 (或已经落回 body): 接过来, 访客点开视频之后按空格是暂停, 不是把页面翻走。
// 焦点已经去了别处 (分块还在路上时访客点了别的控件) 就不抢
const KunVideoFocus = () => {
  const container = useContainer()

  useEffect(() => {
    if (container && document.activeElement?.contains(container)) {
      container.focus({ preventScroll: true })
    }
  }, [container])

  return null
}

export const KunVideoPlayer = ({
  src,
  autoPlay = false
}: KunVideoPlayerProps) => {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = videoRef.current
    return () => {
      // 真卸载时元素已经被摘出文档。开发模式的 StrictMode 多跑的那一轮清理里它还在文档里、
      // 接着要用, 那时不能动它的地址
      if (video && !video.isConnected) {
        releaseVideo(video)
      }
    }
  }, [])

  return (
    <I18nProvider locale="zh-CN">
      <VideoPlayer>
        {/* 固定 16:9, 与点击占位、编辑器节点的外壳同一个比例; 竖屏视频在里面按 contain 留黑边 */}
        <NeutralVideoSkin className="kun-video-player aspect-video w-full">
          <Video
            ref={videoRef}
            src={src}
            autoPlay={autoPlay}
            // 没被点开的播放器 (编辑器里的) 一个字节也不取: 地址失效时皮肤的出错对话框一打开就把焦点
            // 拿走、把页面滚过去, 预取元数据等于让一条坏地址在访客打字的时候抢焦点。按下播放才开始加载,
            // 出错也是在访客正操作这个播放器的时候
            preload={autoPlay ? 'auto' : 'none'}
            playsInline
            // 缺省的回退内容是一条指向 videojs.org 的英文求助链接 (只在不认 <video> 的浏览器里显示)
            fallback={null}
          />
          <KunVideoPreference />
          {autoPlay && <KunVideoFocus />}
        </NeutralVideoSkin>
      </VideoPlayer>
    </I18nProvider>
  )
}
