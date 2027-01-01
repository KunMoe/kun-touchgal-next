'use client'

import { useShallow } from 'zustand/react/shallow'
import { Switch } from '~/components/ui/Switch'
import { useCreateGameStore } from '~/store/editStore'
import { GALGAME_AGE_LIMIT_MAP } from '~/constants/galgame'

interface Props {
  errors: string | undefined
}

export const ContentLimit = ({ errors }: Props) => {
  const { data, update } = useCreateGameStore(
    useShallow((state) => ({ data: state.data, update: state.update }))
  )

  return (
    <div className="space-y-2">
      <h2 className="text-sm font-medium text-foreground">文章内容分级</h2>
      <div className="flex min-h-10 items-center justify-between rounded-xl bg-default-100 px-3 py-2">
        <Switch
          defaultSelected
          color="danger"
          size="md"
          isSelected={data.contentLimit === 'nsfw'}
          onValueChange={(value) => {
            if (value) {
              update({ contentLimit: 'nsfw' })
            } else {
              update({ contentLimit: 'sfw' })
            }
          }}
        >
          <span className="text-sm">
            {GALGAME_AGE_LIMIT_MAP[data.contentLimit]}
          </span>
        </Switch>
      </div>
      {errors && <p className="text-xs text-danger-500">{errors}</p>}
    </div>
  )
}
