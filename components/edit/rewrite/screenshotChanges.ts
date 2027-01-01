import { kunFetchDelete, kunFetchFormData } from '~/utils/kunFetch'

// 重写页上还没提交的截图改动: 只在内存里, 与表单一样不持久化, 点「提交」之后才发出去
export interface RewriteScreenshotChanges {
  // 现有截图里要删掉的 id
  removeIds: number[]
  // 要添加的新图, 按添加的先后; key 只给 React 当 key
  added: { key: number; image: Blob }[]
}

export const NO_REWRITE_SCREENSHOT_CHANGES: RewriteScreenshotChanges = {
  removeIds: [],
  added: []
}

export const countRewriteScreenshotChanges = (
  changes: RewriteScreenshotChanges
) => changes.removeIds.length + changes.added.length

// 提交之后这个游戏会有几张截图
export const countRewriteScreenshots = (
  existingCount: number,
  changes: RewriteScreenshotChanges
) => existingCount - changes.removeIds.length + changes.added.length

// 把改动逐个发给截图的写入口, 返回没成的那几处的提示 (全成是空数组)。由表单在 PUT /api/edit 成功之后调:
// 图片一次只能传一张 (proxy 把请求体截断在 10 MiB), 装不进表单的请求。
// 先删后加: 反过来的话, 满员的游戏「删一张、添一张」会先撞上张数上限。
// 一次只发一个请求: 新图按这里的先后建行, 行的 id 就是游戏页面上的显示顺序
export const applyRewriteScreenshotChanges = async (
  gameId: number,
  changes: RewriteScreenshotChanges
) => {
  const failures: string[] = []

  for (const screenshotId of changes.removeIds) {
    const res = await kunFetchDelete('/game/screenshot', {
      gameId,
      screenshotId
    })
    if (typeof res === 'string') {
      failures.push(`游戏截图删除失败: ${res}`)
    }
  }

  for (const [index, { image }] of changes.added.entries()) {
    const formData = new FormData()
    formData.append('gameId', String(gameId))
    formData.append('image', image)
    const res = await kunFetchFormData('/game/screenshot', formData)
    if (typeof res === 'string') {
      failures.push(`第 ${index + 1} 张新截图上传失败: ${res}`)
    }
  }

  return failures
}
