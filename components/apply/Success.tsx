'use client'

import { useEffect } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Card, CardBody } from '~/components/ui/Card'
import { BadgeCheck, Home, Sparkles } from 'lucide-react'
import { useRouter } from '@bprogress/next/app'
import { useConfetti } from '~/hooks/useConfetti'

export const ApplySuccess = () => {
  const router = useRouter()
  const triggerConfetti = useConfetti()

  useEffect(() => {
    triggerConfetti()
  }, [triggerConfetti])

  return (
    <Card className="mx-auto max-w-96">
      <CardBody className="flex flex-col items-center gap-6 py-8">
        <div className="flex items-center justify-center rounded-full size-20">
          <BadgeCheck
            className="size-20 text-primary-foreground"
            fill="#006FEE"
          />
        </div>

        <div className="space-y-2 text-center">
          <h1 className="text-3xl font-bold">恭喜成为创作者！</h1>
          <p className="text-default-500">您现在可以使用创作者专属功能了</p>
        </div>

        <div className="space-x-4">
          <KunButton
            startContent={<Sparkles className="size-4" />}
            color="primary"
            variant="shadow"
            className="flex-1"
            size="lg"
            onPress={() => router.push('/')}
          >
            开始浏览
          </KunButton>
          <KunButton
            startContent={<Home className="size-4" />}
            variant="bordered"
            className="flex-1"
            size="lg"
            onPress={() => router.push('/')}
          >
            返回首页
          </KunButton>
        </div>
      </CardBody>
    </Card>
  )
}
