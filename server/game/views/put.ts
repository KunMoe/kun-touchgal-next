import { prisma } from '~/prisma/index'
import { kunLog } from '~/lib/log.server'
import { incrementGameViewBuffer } from './buffer'

const logGameViewError = (message: string, error: unknown) => {
  kunLog('game.views_failed', { op: message }, error)
}

export const updateGameViews = async (uniqueId: string) => {
  try {
    await incrementGameViewBuffer(uniqueId)
    return
  } catch (error) {
    logGameViewError('Failed to buffer game view increment:', error)
  }

  try {
    await prisma.orm.public.game
      .where({ unique_id: uniqueId })
      .updateAndCount((game, { fns }) => ({ view: fns.add(game.view, 1) }))
  } catch (error) {
    logGameViewError('Failed to update game views in DB:', error)
  }
}
