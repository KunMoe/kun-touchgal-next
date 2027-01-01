'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { ModalBody, ModalFooter } from '~/components/ui/Modal'
import { ScreenshotPicker } from '~/components/edit/components/ScreenshotPicker'
import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { kunFetchDelete, kunFetchFormData } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import type { GameScreenshot } from '~/types/api/game'

interface Props {
  gameId: number
  screenshots: GameScreenshot[]
  // 每次增删之后拿服务端回传的完整列表换掉
  onChange: (screenshots: GameScreenshot[]) => void
  onClose: () => void
}

// 作品页「管理截图」弹窗的正文: 与换封面一样直接作用于已有的游戏, 增删立即生效。
// 截图列表归持有它的作品页 (components/game/header/Tabs.tsx), 这里受控
export const ScreenshotManager = ({
  gameId,
  screenshots,
  onChange,
  onClose
}: Props) => {
  const [deletingId, setDeletingId] = useState<number | null>(null)

  // 抛错即视为没有收下: 裁剪弹窗提示并留着, 可以直接再试
  const handlePick = async (image: Blob) => {
    const formData = new FormData()
    formData.append('gameId', String(gameId))
    formData.append('image', image)

    const res = await kunFetchFormData('/game/screenshot', formData)
    if (typeof res === 'string') {
      throw new Error(res)
    }
    onChange(res.screenshots)
    toast.success('截图已添加')
  }

  const handleDelete = async (screenshotId: number) => {
    setDeletingId(screenshotId)
    const res = await kunFetchDelete('/game/screenshot', {
      gameId,
      screenshotId
    })
    setDeletingId(null)
    kunErrorHandler(res, (value) => {
      onChange(value.screenshots)
      toast.success('截图已删除')
    })
  }

  return (
    <>
      <ModalBody>
        {screenshots.length > 0 && (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {screenshots.map((screenshot, index) => (
              <li
                key={screenshot.id}
                className="relative overflow-hidden rounded-lg bg-default-100 aspect-video"
              >
                <img
                  src={screenshot.url}
                  alt={`游戏截图 ${index + 1}`}
                  loading="lazy"
                  decoding="async"
                  className="object-contain size-full"
                />
                <KunButton
                  color="danger"
                  variant="solid"
                  size="sm"
                  className="absolute z-10 right-2 top-2"
                  onPress={() => void handleDelete(screenshot.id)}
                  isPending={deletingId === screenshot.id}
                  isDisabled={
                    deletingId !== null && deletingId !== screenshot.id
                  }
                >
                  删除
                </KunButton>
              </li>
            ))}
          </ul>
        )}

        {screenshots.length < GAME_SCREENSHOT_LIMIT ? (
          <ScreenshotPicker onPick={handlePick} />
        ) : (
          <p className="text-sm text-default-500">
            已经有 {GAME_SCREENSHOT_LIMIT} 张截图, 删除几张之后才能继续添加
          </p>
        )}

        <p className="text-sm text-default-500">
          添加与删除立即生效, 删除的截图不能恢复
        </p>
      </ModalBody>

      <ModalFooter>
        <KunButton variant="light" onPress={onClose}>
          完成
        </KunButton>
      </ModalFooter>
    </>
  )
}

export default ScreenshotManager
