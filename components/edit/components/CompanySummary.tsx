'use client'

import { Chip } from '~/components/ui/Chip'
import {
  collectExternalTerms,
  externalTermsFromFields,
  removeExternalTerm
} from '~/utils/externalSource'
import { EXTERNAL_SOURCE_META } from '~/constants/externalSource'
import type { KunFormUpdate, PatchFormDataShape } from '~/components/edit/types'

interface Props {
  data: PatchFormDataShape
  update: KunFormUpdate<PatchFormDataShape>
}

export const CompanySummary = ({ data, update }: Props) => {
  // 与提交后入库的是同一份: 一个 chip 就是一个会被关联的会社
  const { companies } = collectExternalTerms(externalTermsFromFields(data))

  if (!companies.length) return null

  return (
    <div className="w-full space-y-2">
      <h2 className="text-xl">游戏会社 (自动获取)</h2>
      <p className="text-sm text-default-500">
        以下会社信息来自各外部数据源，将在提交时自动关联
      </p>
      <div className="flex flex-wrap gap-2">
        {companies.map((entry) => (
          <Chip
            key={`${entry.source}-${entry.name}`}
            variant="flat"
            size="sm"
            onClose={() =>
              update((prev) => removeExternalTerm(prev, 'company', entry.name))
            }
          >
            {entry.name}
            <span className="ml-1 text-default-400">
              ({EXTERNAL_SOURCE_META[entry.source].label})
            </span>
          </Chip>
        ))}
      </div>
    </div>
  )
}
