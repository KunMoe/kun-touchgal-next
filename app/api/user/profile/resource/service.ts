import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getUserInfoSchema } from '~/validations/user'
import {
  getResourceVisibilityWhere,
  type KunViewer
} from '~/server/viewer/contentVisibility'
import {
  toGameWhere,
  type GameVisibility
} from '~/server/viewer/gameVisibility'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import type { UserResource } from '~/types/api/user'

export const getUserGameResource = async (
  input: z.infer<typeof getUserInfoSchema>,
  visibility: GameVisibility,
  viewer: KunViewer
) => {
  const { uid } = input
  const visibilityWhere = toGameWhere(visibility)
  const resourceStatusWhere = getResourceVisibilityWhere(viewer)

  const [data, total] = await Promise.all([
    prisma.game_resource.findMany({
      where: { user_id: uid, game: visibilityWhere, ...resourceStatusWhere },
      select: {
        id: true,
        type: true,
        language: true,
        platform: true,
        emulator_type: true,
        model_name: true,
        created: true,
        game: {
          select: { id: true, unique_id: true, name: true, banner: true }
        }
      },
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
    }),
    prisma.game_resource.count({
      where: { user_id: uid, game: visibilityWhere, ...resourceStatusWhere }
    })
  ])

  const resources: UserResource[] = data.map((res) => ({
    id: res.id,
    gameUniqueId: res.game.unique_id,
    gameId: res.game.id,
    gameName: res.game.name,
    gameBanner: res.game.banner,
    type: res.type,
    language: res.language,
    platform: res.platform,
    emulatorType: res.emulator_type,
    modelName: res.model_name,
    created: toKunIsoDate(res.created)
  }))

  return { resources, total }
}
