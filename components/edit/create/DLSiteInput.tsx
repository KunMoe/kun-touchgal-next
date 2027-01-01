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
  mergeDlsiteFetch
} from '~/components/edit/form/merge'
import type { KunFormUpdate, GameFormDataShape } from '~/components/edit/types'
import type { KunFetchedFor } from '~/components/edit/form/merge'
import type { DlsiteSnapshot } from '~/constants/externalSource'

interface Props {
  errors?: string
  data: GameFormDataShape
  update: KunFormUpdate<GameFormDataShape>
  excludeId?: number
}

export const DLSiteInput = ({ errors, data, update, excludeId }: Props) => {
  const [fetched, setFetched] = useState<KunFetchedFor<DlsiteSnapshot> | null>(
    null
  )
  const [duplicate, setDuplicate] = useState<KunFetchedFor<string> | null>(null)
  const [fetching, setFetching] = useState(false)
  // 只认最后一次发起的抓取, 较早的应答晚到时丢弃
  const tokenRef = useRef(0)
  const preview = fetchedForCurrentId(fetched, 'dlsite', data.dlsiteCode)
  const duplicateUniqueId = fetchedForCurrentId(
    duplicate,
    'dlsite',
    data.dlsiteCode
  )

  const handleFetch = async () => {
    const requestedId = normalizeExternalId('dlsite', data.dlsiteCode)
    if (!requestedId) {
      toast.error('DLSite Code 不可为空')
      return
    }

    if (!/^(RJ|VJ)\d+$/.test(requestedId)) {
      toast.error('DLSite Code 需要以 RJ 或 VJ 开头')
      return
    }

    const token = ++tokenRef.current
    const isStale = () => token !== tokenRef.current
    setFetching(true)

    try {
      const duplicateResult = await kunFetchGet(
        '/edit/duplicate',
        buildDuplicateCheckQuery('dlsite', requestedId, { excludeId })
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

      toast('正在从 DLSite 获取数据...')
      const result = await kunFetchPost('/edit/dlsite', { code: requestedId })
      if (isStale()) {
        return
      }

      if (typeof result === 'string') {
        toast.error(result)
        return
      }

      if (!result.titleDefault) {
        toast.error('未找到对应的 DLSite 数据')
        return
      }

      const applied = applyFetchMerge(update, (prev) =>
        mergeDlsiteFetch(prev, requestedId, result)
      )
      if (!applied) {
        return
      }
      setFetched({ forId: requestedId, data: result })

      toast.success('已获取 DLSite 数据并自动写入表单')
    } catch {
      if (isStale()) {
        return
      }
      setFetched(null)
      toast.error('DLSite API 请求失败, 请稍后重试')
    } finally {
      if (!isStale()) {
        setFetching(false)
      }
    }
  }

  return (
    <ExternalSourceField
      label="DLSite Code"
      placeholder="例如 RJ01405813 或 VJ012345"
      value={data.dlsiteCode}
      onChange={(dlsiteCode) => update({ dlsiteCode })}
      onFetch={handleFetch}
      fetching={fetching}
      error={errors}
      duplicateUniqueId={duplicateUniqueId}
      preview={
        preview && (
          <FetchPreview
            fields={[
              { label: '默认标题', value: preview.titleDefault },
              { label: '日文标题', value: preview.titleJp },
              { label: '英文标题', value: preview.titleEn },
              { label: '标签', value: preview.tags },
              { label: '社团', value: preview.developers[0]?.name ?? '' },
              { label: '发售日期', value: preview.released }
            ]}
          />
        )
      }
    />
  )
}
