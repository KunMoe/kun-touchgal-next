'use client'

import { useEffect, useState } from 'react'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { Input } from '~/components/ui/Input'
import { Textarea } from '~/components/ui/Textarea'
import toast from 'react-hot-toast'
import { kunFetchPost, kunFetchPut } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import {
  KUN_GALGAME_RATING_RECOMMEND_CONST,
  KUN_GALGAME_RATING_RECOMMEND_MAP,
  KUN_GALGAME_RATING_PLAY_STATUS_CONST,
  KUN_GALGAME_RATING_PLAY_STATUS_MAP,
  KUN_GALGAME_RATING_SPOILER_CONST,
  KUN_GALGAME_RATING_SPOILER_MAP
} from '~/constants/galgame'
import type {
  KunPatchRating,
  KunPatchRatingInput,
  KunPatchRatingUpdateInput
} from '~/types/api/galgame'
import { KunButton } from '~/components/ui/Button'
import { KunSelect } from '~/components/ui/Select'
import type { KunSelectOption } from '~/components/ui/Select'

const RECOMMEND_OPTIONS: KunSelectOption<string>[] =
  KUN_GALGAME_RATING_RECOMMEND_CONST.map((value) => ({
    value,
    label: KUN_GALGAME_RATING_RECOMMEND_MAP[value]
  }))

const PLAY_STATUS_OPTIONS: KunSelectOption<string>[] =
  KUN_GALGAME_RATING_PLAY_STATUS_CONST.map((value) => ({
    value,
    label: KUN_GALGAME_RATING_PLAY_STATUS_MAP[value]
  }))

const SPOILER_OPTIONS: KunSelectOption<string>[] =
  KUN_GALGAME_RATING_SPOILER_CONST.map((value) => ({
    value,
    label: KUN_GALGAME_RATING_SPOILER_MAP[value]
  }))

interface PropsBase {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (rating: KunPatchRating) => void
}

interface CreateProps extends PropsBase {
  patchId: number
  initial?: undefined
}

interface EditProps extends PropsBase {
  patchId: number
  initial: KunPatchRating
}

type Props = CreateProps | EditProps

export const RatingModal = ({
  isOpen,
  onClose,
  onSuccess,
  patchId,
  initial
}: Props) => {
  const [loading, setLoading] = useState(false)

  const [recommend, setRecommend] = useState<string>(
    initial?.recommend ?? 'neutral'
  )
  const [overall, setOverall] = useState<number>(initial?.overall ?? 8)
  const [playStatus, setPlayStatus] = useState<string>(
    initial?.playStatus ?? 'in_progress'
  )
  const [shortSummary, setShortSummary] = useState<string>(
    initial?.shortSummary ?? ''
  )
  const [spoilerLevel, setSpoilerLevel] = useState<string>(
    initial?.spoilerLevel ?? 'none'
  )

  useEffect(() => {
    if (initial) {
      setRecommend(initial.recommend)
      setOverall(initial.overall)
      setPlayStatus(initial.playStatus)
      setShortSummary(initial.shortSummary)
      setSpoilerLevel(initial.spoilerLevel)
    } else {
      setRecommend('neutral')
      setOverall(8)
      setPlayStatus('in_progress')
      setShortSummary('')
      setSpoilerLevel('none')
    }
  }, [initial, isOpen])

  const handleSubmit = async () => {
    if (!Number.isInteger(overall) || overall < 1 || overall > 10) {
      toast.error('评分须为 1～10 的整数')
      return
    }
    setLoading(true)

    if (!initial) {
      const res = await kunFetchPost('/patch/rating', {
        patchId,
        recommend: recommend as 'no',
        overall,
        playStatus: playStatus as 'not_started',
        shortSummary,
        spoilerLevel: spoilerLevel as 'none'
      } satisfies KunPatchRatingInput)
      setLoading(false)
      kunErrorHandler(res, (rating) => {
        toast.success('发布评价成功')
        onSuccess?.(rating)
        onClose()
      })
    } else {
      const res = await kunFetchPut('/patch/rating', {
        ratingId: initial.id,
        recommend: recommend as 'no',
        overall,
        playStatus: playStatus as 'not_started',
        shortSummary,
        spoilerLevel: spoilerLevel as 'none'
      } satisfies KunPatchRatingUpdateInput)
      setLoading(false)
      kunErrorHandler(res, (value) => {
        toast.success('更新评价成功')
        onSuccess?.(value)
        onClose()
      })
    }
  }

  return (
    <ModalContent>
      <ModalHeader className="flex flex-col gap-1">
        {initial ? '编辑评分' : '撰写评分'}
      </ModalHeader>
      <ModalBody className="gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <KunSelect
            label="推荐程度"
            options={RECOMMEND_OPTIONS}
            value={recommend}
            onValueChange={setRecommend}
          />

          <Input
            type="number"
            label="总分 (1-10)"
            min={1}
            max={10}
            value={String(overall)}
            onValueChange={(v) => setOverall(Number(v))}
          />

          <KunSelect
            label="游玩状态"
            options={PLAY_STATUS_OPTIONS}
            value={playStatus}
            onValueChange={setPlayStatus}
          />

          <KunSelect
            label="剧透等级"
            options={SPOILER_OPTIONS}
            value={spoilerLevel}
            onValueChange={setSpoilerLevel}
          />
        </div>

        <Textarea
          label="简评"
          placeholder="写下您对这部作品的简评（最多 1314 字）"
          value={shortSummary}
          onValueChange={setShortSummary}
          minRows={4}
          maxRows={10}
        />
      </ModalBody>
      <ModalFooter>
        <KunButton variant="light" onPress={onClose}>
          取消
        </KunButton>
        <KunButton color="primary" onPress={handleSubmit} isPending={loading}>
          {initial ? '保存修改' : '提交评分'}
        </KunButton>
      </ModalFooter>
    </ModalContent>
  )
}
