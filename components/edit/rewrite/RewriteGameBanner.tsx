'use client'

import { Checkbox } from '~/components/ui/Checkbox'
import { Chip } from '~/components/ui/Chip'
import { KunButton } from '~/components/ui/Button'
import { KunImageCropper } from '~/components/kun/cropper/KunImageCropper'
import { cn } from '~/utils/cn'
import { NewImagePreview } from './NewImagePreview'
import type { RewriteBannerChange } from './bannerChange'

interface Props {
  // 页面读库得到的现在的封面
  current: string
  // 还没提交的新封面, 由表单 (RewriteGame.tsx) 持有: 它要据此提醒「有没保存的修改」,
  // 并在 PUT /api/edit 成功之后把新封面发出去 (bannerChange.ts 的 applyRewriteBannerChange)
  change: RewriteBannerChange | null
  onChange: (change: RewriteBannerChange | null) => void
}

const ITEM_CLASS =
  'relative overflow-hidden rounded-lg bg-default-100 aspect-video'

// 重写页的封面图片, 已有游戏换封面的唯一入口 (作品页只展示)。裁剪好的新封面只是记下来, 点「提交」之后
// 才换上; 在那之前现在的封面留在原位、标出来, 新封面可以移除
export const RewriteGameBanner = ({ current, change, onChange }: Props) => {
  return (
    <div className="space-y-2">
      <h2 className="text-xl">封面图片</h2>
      <p className="text-sm text-default-500">
        选一张新图并裁剪即可更换封面,
        不选就保留现在的封面。新封面在点「提交」之后才生效
      </p>

      <KunImageCropper
        aspect={{ x: 16, y: 9 }}
        description="您的预览图片将会被固定为 1280 × 720 分辨率"
        onComplete={(image) =>
          onChange({ image, discardOld: change?.discardOld ?? false })
        }
      />

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        <li className={ITEM_CLASS}>
          <img
            src={current}
            alt="现在的封面"
            loading="lazy"
            decoding="async"
            className={cn('object-contain size-full', change && 'opacity-30')}
          />
          <Chip
            color={change ? 'danger' : 'default'}
            size="sm"
            className="absolute z-10 left-2 top-2"
          >
            {change ? '提交后被替换' : '现在的封面'}
          </Chip>
        </li>
        {change && (
          <li className={ITEM_CLASS}>
            <NewImagePreview image={change.image.cropped} alt="新的封面" />
            <Chip
              color="success"
              size="sm"
              className="absolute z-10 left-2 top-2"
            >
              提交后换上
            </Chip>
            <KunButton
              color="danger"
              variant="solid"
              size="sm"
              className="absolute z-10 right-2 top-2"
              onPress={() => onChange(null)}
            >
              移除
            </KunButton>
          </li>
        )}
      </ul>

      {change && (
        <Checkbox
          isSelected={change.discardOld}
          onValueChange={(discardOld) => onChange({ ...change, discardOld })}
        >
          换上后立即删除旧封面 (撤下违规图片时勾选, 否则旧封面保留 24 小时)
        </Checkbox>
      )}
    </div>
  )
}
