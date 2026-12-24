import * as z from 'zod'
import { kunRequired } from '~/prisma/builder'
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
import { kunList } from '~/server/db/lists'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate } from '~/utils/isoDate'
import type { UserResource } from '~/types/api/user'

export const getUserGameResource = async (
  input: z.infer<typeof getUserInfoSchema>,
  visibility: GameVisibility,
  viewer: KunViewer
) => {
  const { uid } = input
  const matched = prisma.orm.public.game_resource
    .where({ user_id: uid })
    .where((resource) => resource.game.some(toGameWhere(visibility)))
    .where(getResourceVisibilityWhere(viewer))

  const [data, total] = await Promise.all([
    matched
      .select(
        'id',
        'type',
        'language',
        'platform',
        'emulator_type',
        'model_name',
        'created'
      )
      .include('game', (game) =>
        kunRequired(game.select('id', 'unique_id', 'name', 'banner'))
      )
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(matched)
  ])

  const resources: UserResource[] = data.map((res) => ({
    id: res.id,
    gameUniqueId: res.game.unique_id,
    gameId: res.game.id,
    gameName: res.game.name,
    gameBanner: res.game.banner,
    type: kunList(res.type),
    language: kunList(res.language),
    platform: kunList(res.platform),
    emulatorType: kunList(res.emulator_type),
    modelName: res.model_name,
    created: toKunIsoDate(res.created)
  }))

  return { resources, total }
}
