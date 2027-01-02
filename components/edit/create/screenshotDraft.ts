import localforage from 'localforage'

// 建档页还没提交的游戏截图 (浏览器里编好的整张图, 长边至多 3840), 与封面草稿一样放在 localforage: 刷新页面还在。
// 游戏建成之后由提交按钮逐张传到 POST /api/game/screenshot, 草稿在建成的那一刻清掉
const SCREENSHOT_DRAFT_KEY = 'kun-touchgal-screenshots'

// 对这份草稿的改动 (添加、移除、清空) 排成一条队列。队列归草稿、不归哪个组件: 截图区
// (GameScreenshots.tsx) 的一步要先编码再写, 提交按钮与「清除本地草稿」都在别的组件里, 要等这些步走完
// 才读、才清。不等的话, 读到的是处理到一半的那几张; 清掉之后还在途的几步又把整份写回来, 上一个游戏的
// 截图就留给了下一个
let queue: Promise<unknown> = Promise.resolve()

export const queueScreenshotDraftStep = <T>(
  step: () => Promise<T> | T
): Promise<T> => {
  const run = queue.then(step)
  // 失败的一步由发起它的那一处提示, 不连累排在后面的
  queue = run.catch(() => undefined)
  return run
}

export const readScreenshotDraft = async (): Promise<Blob[]> =>
  (await localforage.getItem<Blob[]>(SCREENSHOT_DRAFT_KEY)) ?? []

// 提交时取这一份: 刚选的图可能还在编码, 等排着的改动都落定再读
export const settleScreenshotDraft = () =>
  queueScreenshotDraftStep(readScreenshotDraft)

// 只在队列的一步里调 (GameScreenshots.tsx 的 enqueue)
export const writeScreenshotDraft = async (images: Blob[]) => {
  await localforage.setItem(SCREENSHOT_DRAFT_KEY, images)
}

// 排在还在途的改动后面: 清完不会再被写回来
export const clearScreenshotDraft = () =>
  queueScreenshotDraftStep(() => localforage.removeItem(SCREENSHOT_DRAFT_KEY))
