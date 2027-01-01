import { kunRoute } from '~/app/api/utils/kunRoute'
import { KUN_BODY_BUDGET } from '~/constants/bodyBudget'
import {
  createGameScreenshotSchema,
  deleteGameScreenshotSchema
} from '~/validations/game'
import {
  addGameScreenshot,
  removeGameScreenshot
} from '~/server/storage/gameScreenshot'
import { isExistingGame } from '../_queries'
import { encodeGameScreenshot } from './_upload'

const uploadGameScreenshot = async (gameId: number, image: ArrayBuffer) => {
  // 编码要几秒, 不存在的游戏先挡掉; 是否存在、放没放满以建行时行锁下的读为准
  if (!(await isExistingGame(gameId))) {
    return '这个 Galgame 不存在'
  }

  const encoded = await encodeGameScreenshot(image)
  if (typeof encoded === 'string') {
    return encoded
  }

  return addGameScreenshot(gameId, encoded)
}

// 截图是条目内容的一部分, 与重写同一个能力。一次一张: 建档页与重写页的截图区都逐张传。
// 收一张图, 存成灯箱大图与页面小图两个对象 (_upload.ts)
export const POST = kunRoute.post({
  auth: 'user',
  capability: 'galgame.rewrite',
  form: true,
  maxBytes: KUN_BODY_BUDGET.image,
  input: createGameScreenshotSchema,
  handler: async ({ input }) =>
    uploadGameScreenshot(input.gameId, await input.image.arrayBuffer())
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  capability: 'galgame.rewrite',
  input: deleteGameScreenshotSchema,
  handler: ({ input }) => removeGameScreenshot(input.gameId, input.screenshotId)
})
