'use client'

import { useEffect } from 'react'
import { ErrorComponent } from '~/components/error/ErrorComponent'
import { isKunChunkLoadError } from '~/utils/kunChunkLoad'
import toast from 'react-hot-toast'

// 「重试」接 Next 给的 retry (重新取服务端数据再清掉错误), 不接 reset: reset 只清掉错误,
// 服务端组件抛的错会从同一份 RSC 载荷里原样再抛一次
export default function Error({
  error,
  retry
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  // 重试之后仍然失败时错误卡看上去没有变化, 靠这条提示告诉用户
  useEffect(() => {
    toast.error('页面加载失败, 请稍后重试')
  }, [error])

  // 分块没取到时 retry 救不回来: 失败记在 React.lazy (next/dynamic) 的组件上, 重新渲染抛的还是它,
  // 换一个页面也带着, 只有重新加载文档才会再取。这时整页已经是错误卡, 刷新没有可丢的输入
  if (isKunChunkLoadError(error)) {
    return (
      <ErrorComponent
        error="页面资源加载失败, 请重试"
        retry={() => window.location.reload()}
      />
    )
  }

  return (
    <ErrorComponent error={error.message} digest={error.digest} retry={retry} />
  )
}
