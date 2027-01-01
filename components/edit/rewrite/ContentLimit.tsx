'use client'

import { Switch } from '~/components/ui/Switch'
import { GALGAME_AGE_LIMIT_MAP } from '~/constants/galgame'

interface Props {
  contentLimit: string
  onChange: (contentLimit: string) => void
  errors: string | undefined
}

export const ContentLimit = ({ contentLimit, onChange, errors }: Props) => {
  return (
    <div className="space-y-2">
      <h2 className="text-sm font-medium text-foreground">文章内容分级</h2>
      <div className="flex min-h-10 items-center justify-between rounded-xl bg-default-100 px-3 py-2">
        <Switch
          defaultSelected
          color="danger"
          size="md"
          isSelected={contentLimit === 'nsfw'}
          onValueChange={(value) => onChange(value ? 'nsfw' : 'sfw')}
        >
          <span className="text-sm">{GALGAME_AGE_LIMIT_MAP[contentLimit]}</span>
        </Switch>
      </div>
      {errors && <p className="text-xs text-danger-500">{errors}</p>}
    </div>
  )
}
