'use client'

import React, { useCallback, useEffect, useRef } from 'react'
import Plyr from 'plyr'
import 'plyr/dist/plyr.css'

interface VideoPlayerProps {
  src: string
  className?: string
  onReady?: () => void
  autoPlay?: boolean
}

// 只从文档里摘掉的 <video> 会把在途的下载读完, 去掉地址再 load() 才放得掉
const releaseVideo = (video: HTMLVideoElement) => {
  video.replaceChildren()
  video.removeAttribute('src')
  video.load()
}

export const KunPlyr = ({
  src,
  className = '',
  onReady,
  autoPlay = false
}: VideoPlayerProps) => {
  const hostRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<Plyr | null>(null)
  const onReadyRef = useRef(onReady)
  const didNotifyReadyRef = useRef(false)

  useEffect(() => {
    onReadyRef.current = onReady
  }, [onReady])

  const notifyReady = useCallback(() => {
    if (didNotifyReadyRef.current) {
      return
    }

    didNotifyReadyRef.current = true
    onReadyRef.current?.()
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) {
      return
    }

    const video = document.createElement('video')
    const source = document.createElement('source')
    video.className = `plyr-react ${className}`.trim()
    video.playsInline = true
    video.autoplay = autoPlay
    const shouldAutoLoad = autoPlay || Boolean(onReadyRef.current)
    video.preload = shouldAutoLoad ? 'auto' : 'metadata'
    source.src = src
    source.type = 'video/mp4'
    video.append(source)
    host.replaceChildren(video)

    let cancelled = false
    let hasMediaData = video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA

    const playWhenRequested = (player: Plyr) => {
      if (!autoPlay) {
        return
      }

      const playResult = player.play()
      if (playResult) {
        void playResult.catch(() => undefined)
      }
    }

    const notifyReadyWhenLoaded = () => {
      const player = playerRef.current
      if (cancelled || !hasMediaData || !player) {
        return
      }

      notifyReady()
      playWhenRequested(player)
    }

    const handleLoadedData = () => {
      hasMediaData = true
      notifyReadyWhenLoaded()
    }

    video.addEventListener('loadeddata', handleLoadedData, { once: true })

    const id = window.setTimeout(() => {
      if (cancelled || playerRef.current) {
        return
      }

      playerRef.current = new Plyr(video, {
        controls: [
          'play-large',
          'play',
          'progress',
          'current-time',
          'mute',
          'volume',
          'captions',
          'settings',
          'pip',
          'airplay',
          'fullscreen'
        ],
        settings: ['captions', 'quality', 'speed'],
        // 这两项的默认值都指向 cdn.plyr.io: 图标精灵是跨源地址时, Plyr 把它取回来用 innerHTML
        // 注入页面; 销毁播放器时把 <video> 的地址换成那边的 blank.mp4 再 load()。同源的精灵由
        // <use> 直接引用, 不取也不注入; 地址为空时 load() 照样重置这个元素, 只是不再发请求。
        // public/plyr/ 那份与包里的是否一致由 ../__tests__/plyrVendorContract.test.ts 核对
        iconUrl: '/plyr/plyr.svg',
        blankVideo: ''
      })
      notifyReadyWhenLoaded()
    }, 0)

    if (hasMediaData) {
      notifyReadyWhenLoaded()
    } else if (shouldAutoLoad) {
      video.load()
    }

    return () => {
      cancelled = true
      video.removeEventListener('loadeddata', handleLoadedData)
      window.clearTimeout(id)
      if (playerRef.current) {
        playerRef.current.destroy()
        playerRef.current = null
      }
      // destroy() 只重置它自己用的那个元素, 随后把建播放器时克隆的原始 <video> (带着 <source>
      // 与 preload) 放回 host, 这份克隆接着读同一个下载; 播放器还没建起来就卸载时, host 里是
      // 上面建的那个 <video>
      host.querySelectorAll('video').forEach(releaseVideo)
      host.replaceChildren()
    }
  }, [autoPlay, className, notifyReady, src])

  return <div ref={hostRef} className={className} />
}
