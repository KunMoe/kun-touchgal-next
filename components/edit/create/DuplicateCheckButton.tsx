'use client'

import { useState } from 'react'
import { ExternalLink, Search, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import localforage from 'localforage'
import { createGameEditStoreKey, useCreateGameStore } from '~/store/editStore'
import { kunFetchGet } from '~/utils/kunFetch'
import { errorReporter } from '~/utils/kunErrorHandler'
import { normalizeExternalId } from '~/utils/normalizeExternalId'
import { KunButton } from '~/components/ui/Button'
import { KunLinkButton } from '~/components/ui/LinkButton'
import { clearScreenshotDraft } from './screenshotDraft'

export const DuplicateCheckButton = () => {
  const data = useCreateGameStore((state) => state.data)
  const [checking, setChecking] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [duplicateUniqueId, setDuplicateUniqueId] = useState<string | null>(
    null
  )

  const buildPayload = () => ({
    vndbId: normalizeExternalId('vndb', data.vndbId),
    vndbRelationId: normalizeExternalId('vndbRelation', data.vndbRelationId),
    dlsiteCode: normalizeExternalId('dlsite', data.dlsiteCode),
    title: data.name.trim()
  })

  const handleCheckDuplicate = async () => {
    const payload = buildPayload()

    if (
      !payload.vndbId &&
      !payload.vndbRelationId &&
      !payload.dlsiteCode &&
      !payload.title
    ) {
      toast.error('请至少填写一个可用的查重字段')
      return
    }

    setChecking(true)
    setDuplicateUniqueId(null)
    try {
      const response = await kunFetchGet('/edit/duplicate', {
        vndbId: payload.vndbId,
        vndbRelationId: payload.vndbRelationId,
        dlsiteCode: payload.dlsiteCode,
        title: payload.title
      })

      if (typeof response === 'string') {
        toast.error(response)
        return
      }

      if (response?.uniqueId) {
        setDuplicateUniqueId(response.uniqueId)
        toast.error('发现重复记录, 点击跳转到重复的游戏')
      } else {
        toast.success('检查完成, 未找到重复游戏')
      }
    } catch (error) {
      toast.error('查重失败, 请稍后再试')
    } finally {
      setChecking(false)
    }
  }

  const handleClearDraft = async () => {
    setClearing(true)
    try {
      // 截图草稿排在最前: 它要等还在编码的那几张走完才清得干净 (screenshotDraft.ts 的队列),
      // 一次拖进十几张时要几秒, 按钮这期间在途
      await clearScreenshotDraft()
      await localforage.removeItem('kun-touchgal-banner')
      await localforage.removeItem('kun-touchgal-banner-original')
      localStorage.removeItem(createGameEditStoreKey)
      window.location.reload()
    } catch (error) {
      errorReporter(error)
      setClearing(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <KunButton
        color="secondary"
        variant="flat"
        size="sm"
        startContent={!checking ? <Search className="size-3.5" /> : null}
        onPress={handleCheckDuplicate}
        isPending={checking}
      >
        检查重复
      </KunButton>

      <KunButton
        color="danger"
        variant="flat"
        size="sm"
        startContent={!clearing ? <Trash2 className="size-3.5" /> : null}
        onPress={handleClearDraft}
        isPending={clearing}
      >
        清除本地草稿
      </KunButton>

      {duplicateUniqueId && (
        <KunLinkButton
          color="warning"
          target="_blank"
          href={`/${duplicateUniqueId}`}
          variant="flat"
          size="sm"
          endContent={<ExternalLink className="size-3.5" />}
        >
          查看重复游戏
        </KunLinkButton>
      )}
    </div>
  )
}
