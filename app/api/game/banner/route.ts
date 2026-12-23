import { kunRoute } from '~/app/api/utils/kunRoute'
import { KUN_BODY_BUDGET } from '~/constants/bodyBudget'
import { prisma } from '~/prisma/index'
import { updateGameBannerSchema } from '~/validations/game'
import { encodeGameBanner } from '~/app/api/edit/_upload'
import { replaceGameBanner } from '~/server/storage/gameBanner'

const updateGameBanner = async (
  image: ArrayBuffer,
  gameId: number,
  originalImage: ArrayBuffer | undefined,
  discardOld: boolean
) => {
  // 编码要几秒, 不存在的游戏先挡掉; 是否存在以换指针时行锁下的读为准
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { id: true }
  })
  if (!game) {
    return '这个 Galgame 不存在'
  }

  const encoded = await encodeGameBanner(image, originalImage)
  if (typeof encoded === 'string') {
    return encoded
  }

  return replaceGameBanner(gameId, encoded, { discardOld })
}

export const POST = kunRoute.post({
  auth: 'user',
  capability: 'banner.edit',
  form: true,
  maxBytes: KUN_BODY_BUDGET.imagePair,
  input: updateGameBannerSchema,
  handler: async ({ input }) => {
    const image = await input.image.arrayBuffer()
    const originalImage = input.imageOriginal
      ? await input.imageOriginal.arrayBuffer()
      : undefined

    return updateGameBanner(
      image,
      input.gameId,
      originalImage,
      input.discardOld === 'true'
    )
  }
})
