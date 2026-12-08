import { kunExcerpt, kunHtmlToText } from '~/server/content/text'
import { generateNullMetadata } from '~/utils/noIndex'
import { kunPageMetadata } from '~/utils/pageMetadata'
import { getResourcePageTitle } from '~/utils/patch/getResourcePageTitle'
import { buildResourceDetailPath } from '~/utils/patch/patchLink'
import type { Metadata } from 'next'
import type { PatchResourceDetail } from '~/app/api/patch/resource/detail'

export const generateKunMetadataTemplate = (
  detail: PatchResourceDetail,
  nsfwAllowed: boolean
): Metadata => {
  if (detail.contentLimit === 'nsfw' && !nsfwAllowed) {
    return generateNullMetadata('')
  }

  const { resource } = detail

  return kunPageMetadata({
    title: `${getResourcePageTitle(resource)} | ${detail.patchName}`,
    description: kunExcerpt(kunHtmlToText(resource.noteHtml), 170),
    canonicalPath: buildResourceDetailPath(resource.uniqueId, resource.id),
    social: { article: {}, card: 'summary' }
  })
}
