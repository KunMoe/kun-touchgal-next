import localforage from 'localforage'

// 建档页还没提交的游戏截图 (浏览器里编好的整张图, 至多 1920×1080), 与封面草稿一样放在 localforage: 刷新页面还在。
// 游戏建成之后由提交按钮逐张传到 POST /api/game/screenshot, 再清掉
const SCREENSHOT_DRAFT_KEY = 'kun-touchgal-screenshots'

export const readScreenshotDraft = async (): Promise<Blob[]> =>
  (await localforage.getItem<Blob[]>(SCREENSHOT_DRAFT_KEY)) ?? []

export const writeScreenshotDraft = async (images: Blob[]) => {
  await localforage.setItem(SCREENSHOT_DRAFT_KEY, images)
}

export const clearScreenshotDraft = () =>
  localforage.removeItem(SCREENSHOT_DRAFT_KEY)
