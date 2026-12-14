import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getUserInfoSchema } from '~/validations/user'
import {
  getResourceVisibilityWhere,
  type KunViewer
} from '~/server/viewer/contentVisibility'
import {
  toPatchWhere,
  type PatchVisibility
} from '~/server/viewer/patchVisibility'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import type { UserResource } from '~/types/api/user'

export const getUserPatchResource = async (
  input: z.infer<typeof getUserInfoSchema>,
  visibility: PatchVisibility,
  viewer: KunViewer
) => {
  const { uid } = input
  const visibilityWhere = toPatchWhere(visibility)
  const resourceStatusWhere = getResourceVisibilityWhere(viewer)

  const [data, total] = await Promise.all([
    prisma.patch_resource.findMany({
      where: { user_id: uid, patch: visibilityWhere, ...resourceStatusWhere },
      select: {
        id: true,
        type: true,
        language: true,
        platform: true,
        emulator_type: true,
        model_name: true,
        created: true,
        patch: {
          select: { id: true, unique_id: true, name: true, banner: true }
        }
      },
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
    }),
    prisma.patch_resource.count({
      where: { user_id: uid, patch: visibilityWhere, ...resourceStatusWhere }
    })
  ])

  const resources: UserResource[] = data.map((res) => ({
    id: res.id,
    patchUniqueId: res.patch.unique_id,
    patchId: res.patch.id,
    patchName: res.patch.name,
    patchBanner: res.patch.banner,
    type: res.type,
    language: res.language,
    platform: res.platform,
    emulatorType: res.emulator_type,
    modelName: res.model_name,
    created: toKunIsoDate(res.created)
  }))

  return { resources, total }
}
