'use client'

import { KunImageCropper } from '~/components/kun/cropper/KunImageCropper'

interface Props {
  // 每裁好一张调用一次; 抛错即视为没有收下, 裁剪弹窗提示并留着
  onPick: (image: Blob) => Promise<void> | void
}

// 添加一张游戏截图: 与封面同一个裁剪 / 打码弹窗, 只是不限比例、选框从整张图起。
// 作品页的截图管理 (立即上传) 用它; 建档页不开弹窗, 整张直接加入 (components/edit/create/GameScreenshots.tsx)。
// 裁剪弹窗成对给出的原图用不上, 只取裁好的那张
export const ScreenshotPicker = ({ onPick }: Props) => {
  return (
    <KunImageCropper
      aspect="free"
      description="拖动选框可以裁剪, 不动就是整张图; 图片最大保存为 1920 × 1080"
      onComplete={({ cropped }) => onPick(cropped)}
    />
  )
}
