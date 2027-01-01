'use client'

import { Chip } from '~/components/ui/Chip'
import {
  collectExternalTerms,
  externalTermsFromFields,
  removeExternalTerm
} from '~/utils/externalSource'
import { EXTERNAL_SOURCE_META } from '~/constants/externalSource'
import type { KunFormUpdate, GameFormDataShape } from '~/components/edit/types'

interface Props {
  data: GameFormDataShape
  update: KunFormUpdate<GameFormDataShape>
}

export const CompanySummary = ({ data, update }: Props) => {
  // 与提交后入库的是同一份: 一个 chip 就是一个会被关联的会社
  const { companies } = collectExternalTerms(externalTermsFromFields(data))

  if (!companies.length) return null

  return (
    <div className="w-full space-y-2.5 rounded-xl border border-default-200/80 bg-default-50/40 p-3.5 dark:bg-default-100/20">
      <h2 className="text-sm font-semibold text-foreground">游戏会社</h2>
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
            <span className="ml-1 text-default-500">
              ({EXTERNAL_SOURCE_META[entry.source].label})
            </span>
          </Chip>
        ))}
      </div>
    </div>
  )
}
