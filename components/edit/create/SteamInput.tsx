'use client'

import { useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { normalizeExternalId } from '~/utils/normalizeExternalId'
import { FetchPreview } from '~/components/edit/components/FetchPreview'
import { ExternalSourceField } from '~/components/edit/components/ExternalSourceField'
import {
  applyFetchMerge,
  buildDuplicateCheckQuery,
  fetchedForCurrentId,
  mergeSteamFetch,
  steamAliasTitles
} from '~/components/edit/form/merge'
import type { KunFormUpdate, GameFormDataShape } from '~/components/edit/types'
import type { KunFetchedFor } from '~/components/edit/form/merge'
import type { SteamSnapshot } from '~/constants/externalSource'

interface Props {
  errors?: string
  data: GameFormDataShape
  update: KunFormUpdate<GameFormDataShape>
  excludeId?: number
}

export const SteamInput = ({ errors, data, update, excludeId }: Props) => {
  const [fetched, setFetched] = useState<KunFetchedFor<SteamSnapshot> | null>(
    null
  )
  const [duplicate, setDuplicate] = useState<KunFetchedFor<string> | null>(null)
  const [fetching, setFetching] = useState(false)
  // 只认最后一次发起的抓取, 较早的应答晚到时丢弃
  const tokenRef = useRef(0)
  const preview = fetchedForCurrentId(fetched, 'steam', data.steamId)
  const duplicateUniqueId = fetchedForCurrentId(
    duplicate,
    'steam',
    data.steamId
  )

  const handleFetch = async () => {
    const requestedId = normalizeExternalId('steam', data.steamId)
    if (!requestedId) {
      toast.error('Steam ID 不可为空')
      return
    }

    if (!/^\d+$/.test(requestedId)) {
      toast.error('Steam ID 必须为纯数字')
      return
    }

    const token = ++tokenRef.current
    const isStale = () => token !== tokenRef.current
    setFetching(true)

    try {
      const duplicateResult = await kunFetchGet(
        '/edit/duplicate',
        buildDuplicateCheckQuery('steam', requestedId, { excludeId })
      )
      if (isStale()) {
        return
      }

      if (typeof duplicateResult !== 'string' && duplicateResult?.uniqueId) {
        setDuplicate({ forId: requestedId, data: duplicateResult.uniqueId })
        toast.error('发现重复游戏条目, 请勿重复提交')
        return
      }
      setDuplicate(null)

      toast('正在从 Steam 获取数据...')
      const result = await kunFetchPost('/edit/steam', { steamId: requestedId })
      if (isStale()) {
        return
      }

      if (typeof result === 'string') {
        toast.error(result)
        return
      }

      if (!result?.name) {
        toast.error('未找到对应的 Steam 游戏')
        return
      }

      const applied = applyFetchMerge(update, (prev) =>
        mergeSteamFetch(prev, requestedId, result)
      )
      if (!applied) {
        return
      }
      setFetched({ forId: requestedId, data: result })

      toast.success(`确认: ${result.name}`)
    } catch {
      if (isStale()) {
        return
      }
      setFetched(null)
      toast.error('Steam API 请求失败, 请稍后重试')
    } finally {
      if (!isStale()) {
        setFetching(false)
      }
    }
  }

  return (
    <ExternalSourceField
      label="Steam ID"
      placeholder="例如 3655150"
      value={data.steamId}
      onChange={(steamId) => update({ steamId })}
      onFetch={handleFetch}
      fetching={fetching}
      error={errors}
      duplicateUniqueId={duplicateUniqueId}
      preview={
        preview && (
          <FetchPreview
            fields={[
              { label: '游戏名', value: preview.name ?? '' },
              { label: '别名', value: steamAliasTitles(preview) },
              { label: '标签', value: preview.tags },
              { label: '发售日期', value: preview.released },
              {
                label: '开发商',
                value: preview.developers.map((d) => d.name)
              }
            ]}
          />
        )
      }
    />
  )
}
