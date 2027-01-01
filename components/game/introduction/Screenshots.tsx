'use client'

import { useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader
} from '~/components/ui/Modal'
import { KunLoading } from '~/components/kun/Loading'
import { kunLazy, kunPreloadIntentProps } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { useUserStore } from '~/store/userStore'
import { can } from '~/constants/permission'
import type { GameScreenshot } from '~/types/api/game'

// 裁剪 / 打码弹窗一族都在这个分块里, 只有点了「管理截图」的管理员才取
const ScreenshotManager = kunLazy(
  () => import('./ScreenshotManager').then((module) => module.default),
  {
    fallback: () => (
      <ModalBody>
        <KunLoading className="min-h-48" hint="正在加载截图管理..." />
      </ModalBody>
    ),
    failed: kunLazyDialogFailed
  }
)

interface Props {
  gameId: number
  screenshots: GameScreenshot[]
  onChange: (screenshots: GameScreenshot[]) => void
}

// 「游戏截图」模块。列表由作品页的标签栏持有 (Tabs.tsx): 这个页签切走即卸载, 状态放在这里的话,
// 切回来会退回页面下发的旧列表, 刚删掉的截图又以裂图出现
export const GameScreenshots = ({ gameId, screenshots, onChange }: Props) => {
  const [isManaging, setIsManaging] = useState(false)
  const canManage = useUserStore((state) => can(state.user, 'galgame.rewrite'))

  // 没有截图的游戏, 访客看不到这个模块; 管理员仍看得到入口
  if (!screenshots.length && !canManage) {
    return null
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="flex items-center justify-between gap-3 pt-8 mt-12 border-t border-default-200">
        <h2 className="text-2xl">游戏截图</h2>
        {canManage && (
          <KunButton
            size="sm"
            variant="flat"
            onPress={() => setIsManaging(true)}
            {...kunPreloadIntentProps(ScreenshotManager)}
          >
            管理截图
          </KunButton>
        )}
      </div>

      {screenshots.length > 0 ? (
        // data-kun-lightbox: 页面级灯箱 (KunAutoImageViewer) 认领这里面的图片
        <ul
          data-kun-lightbox=""
          className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
        >
          {screenshots.map((screenshot, index) => (
            <li
              key={screenshot.id}
              className="overflow-hidden rounded-lg bg-default-100 aspect-video"
            >
              <img
                src={screenshot.url}
                alt={`游戏截图 ${index + 1}`}
                loading="lazy"
                decoding="async"
                className="object-contain size-full"
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-default-500">这个 Galgame 还没有游戏截图</p>
      )}

      {isManaging && (
        <Modal
          isOpen={isManaging}
          onClose={() => setIsManaging(false)}
          placement="center"
          size="2xl"
          scrollBehavior="inside"
        >
          <ModalContent>
            <ModalHeader className="flex flex-col gap-1">
              管理游戏截图
            </ModalHeader>
            <ScreenshotManager
              gameId={gameId}
              screenshots={screenshots}
              onChange={onChange}
              onClose={() => setIsManaging(false)}
            />
          </ModalContent>
        </Modal>
      )}
    </div>
  )
}
