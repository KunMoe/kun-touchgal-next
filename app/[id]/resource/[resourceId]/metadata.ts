import { kunExcerpt, kunHtmlToText } from '~/server/content/text'
import { generateNullMetadata } from '~/utils/noIndex'
import { kunPageMetadata } from '~/utils/pageMetadata'
import { getResourcePageTitle } from '~/utils/game/getResourcePageTitle'
import { buildResourceDetailPath } from '~/utils/game/gameLink'
import type { Metadata } from 'next'
import type { GameResourceDetail } from '~/app/api/game/resource/detail'

export const generateKunMetadataTemplate = (
  detail: GameResourceDetail,
  nsfwAllowed: boolean
): Metadata => {
  if (detail.contentLimit === 'nsfw' && !nsfwAllowed) {
    return generateNullMetadata('')
  }

  const { resource } = detail

  return kunPageMetadata({
    title: `${getResourcePageTitle(resource)} | ${detail.gameName}`,
    description: kunExcerpt(kunHtmlToText(resource.noteHtml), 170),
    canonicalPath: buildResourceDetailPath(resource.uniqueId, resource.id),
    social: { article: {}, card: 'summary' }
  })
}
