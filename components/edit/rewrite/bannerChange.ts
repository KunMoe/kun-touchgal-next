import { kunFetchFormData } from '~/utils/kunFetch'
import type { KunImageEditResult } from '~/components/kun/cropper/render'

// 重写页上还没提交的新封面: 只在内存里, 与表单一样不持久化, 点「提交」之后才发出去
export interface RewriteBannerChange {
  // 裁剪弹窗一次交出的封面与原图, 只作为一对存取
  image: KunImageEditResult
  // 撤下违规图片时勾选: 旧封面不留宽限期, 换上新的之后立即删除
  discardOld: boolean
}

// 把新封面发给换封面的入口, 返回没成的提示 (换成了或没有新封面是空数组)。由表单在 PUT /api/edit
// 成功之后调: 表单没被收下 (校验、冲突) 时封面不动
export const applyRewriteBannerChange = async (
  gameId: number,
  change: RewriteBannerChange | null
) => {
  if (!change) {
    return []
  }

  const formData = new FormData()
  formData.append('gameId', String(gameId))
  formData.append('image', change.image.cropped)
  formData.append('imageOriginal', change.image.original)
  if (change.discardOld) {
    formData.append('discardOld', 'true')
  }
  const res = await kunFetchFormData('/game/banner', formData)
  return typeof res === 'string' ? [`封面图片更换失败: ${res}`] : []
}
