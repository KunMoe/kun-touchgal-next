'use client'

import { KunButton } from '~/components/ui/Button'
import { Card, CardBody, CardFooter, CardHeader } from '~/components/ui/Card'
import { AlertTriangle, ArrowLeft, Home, RefreshCw } from 'lucide-react'
import { useTransition } from 'react'
import { useRouter } from '@bprogress/next/app'

interface ErrorComponentProps {
  error: string
  // 服务端渲染错误的编号 (Next 的 error.digest), 与服务端日志 request.unhandled 的 digest 对应
  digest?: string
  // 传了才显示「重试」
  retry?: () => void
}

export const ErrorComponent = ({
  error,
  digest,
  retry
}: ErrorComponentProps) => {
  const router = useRouter()
  const [isRetrying, startRetry] = useTransition()

  return (
    <div className="flex items-center justify-center p-8 size-full">
      <Card className="w-full max-w-lg shadow-2xl">
        <CardHeader className="flex gap-3 px-8 pt-8">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-full bg-danger-50">
              <AlertTriangle className="size-8 text-danger" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground">出错了</h1>
              <p className="text-default-500">发生了一些意外情况</p>
            </div>
          </div>
        </CardHeader>
        <CardBody className="px-8">
          <div className="p-4 mt-4 rounded-lg bg-danger-50">
            <p className="font-mono text-sm text-danger">{error}</p>
          </div>
          {digest && (
            <p className="mt-2 font-mono text-xs text-default-500 select-all">
              错误编号: {digest}
            </p>
          )}
        </CardBody>
        <CardFooter className="flex flex-wrap gap-2 px-8 pb-8">
          <KunButton
            startContent={<ArrowLeft className="size-4" />}
            variant="flat"
            color="primary"
            onPress={() => router.back()}
          >
            返回上一页
          </KunButton>
          {retry && (
            <KunButton
              startContent={<RefreshCw className="size-4" />}
              variant="flat"
              color="primary"
              isPending={isRetrying}
              onPress={() => startRetry(() => retry())}
            >
              重试
            </KunButton>
          )}
          <KunButton
            startContent={<Home className="size-4" />}
            color="primary"
            onPress={() => router.push('/')}
          >
            返回首页
          </KunButton>
        </CardFooter>
      </Card>
    </div>
  )
}
