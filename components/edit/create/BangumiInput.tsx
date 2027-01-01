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
  mergeBangumiFetch
} from '~/components/edit/form/merge'
import type { KunFormUpdate, GameFormDataShape } from '~/components/edit/types'
import type { KunFetchedFor } from '~/components/edit/form/merge'
import type { BangumiSnapshot } from '~/constants/externalSource'

interface Props {
  errors?: string
  data: GameFormDataShape
  update: KunFormUpdate<GameFormDataShape>
  excludeId?: number
}

export const BangumiInput = ({ errors, data, update, excludeId }: Props) => {
  const [fetched, setFetched] = useState<KunFetchedFor<BangumiSnapshot> | null>(
    null
  )
  const [duplicate, setDuplicate] = useState<KunFetchedFor<string> | null>(null)
  const [fetching, setFetching] = useState(false)
  // 只认最后一次发起的抓取, 较早的应答晚到时丢弃
  const tokenRef = useRef(0)
  const preview = fetchedForCurrentId(fetched, 'bangumi', data.bangumiId)
  const duplicateUniqueId = fetchedForCurrentId(
    duplicate,
    'bangumi',
    data.bangumiId
  )

  const handleFetch = async () => {
    const requestedId = normalizeExternalId('bangumi', data.bangumiId)
    if (!requestedId) {
      toast.error('Bangumi ID 不可为空')
      return
    }

    if (!/^\d+$/.test(requestedId)) {
      toast.error('Bangumi ID 必须为纯数字')
      return
    }

    const token = ++tokenRef.current
    const isStale = () => token !== tokenRef.current
    setFetching(true)

    try {
      const duplicateResult = await kunFetchGet(
        '/edit/duplicate',
        buildDuplicateCheckQuery('bangumi', requestedId, { excludeId })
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

      toast('正在从 Bangumi 获取数据...')
      const result = await kunFetchPost('/edit/bangumi', {
        bangumiId: requestedId
      })
      if (isStale()) {
        return
      }

      if (typeof result === 'string') {
        toast.error(result)
        return
      }

      const displayName = result.nameCn || result.name
      if (!displayName) {
        toast.error('未找到对应的 Bangumi 条目')
        return
      }

      const applied = applyFetchMerge(update, (prev) =>
        mergeBangumiFetch(prev, requestedId, result)
      )
      if (!applied) {
        return
      }
      setFetched({ forId: requestedId, data: result })

      toast.success(`确认: ${displayName}`)
    } catch {
      if (isStale()) {
        return
      }
      setFetched(null)
      toast.error('Bangumi API 请求失败, 请稍后重试')
    } finally {
      if (!isStale()) {
        setFetching(false)
      }
    }
  }

  return (
    <ExternalSourceField
      label="Bangumi ID"
      placeholder="例如 172612"
      value={data.bangumiId}
      onChange={(bangumiId) => update({ bangumiId })}
      onFetch={handleFetch}
      fetching={fetching}
      error={errors}
      duplicateUniqueId={duplicateUniqueId}
      preview={
        preview && (
          <FetchPreview
            fields={[
              { label: '名称', value: preview.name },
              { label: '中文名', value: preview.nameCn },
              { label: '发售日期', value: preview.released },
              { label: '标签', value: preview.tags },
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
