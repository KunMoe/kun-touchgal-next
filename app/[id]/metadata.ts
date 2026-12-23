import { kunMoyuMoe } from '~/config/moyu-moe'
import { kunExcerpt, kunHtmlToText } from '~/server/content/text'
import { getGamePageTitle } from '~/utils/game/getGamePageTitle'
import { generateNullMetadata } from '~/utils/noIndex'
import { kunPageMetadata } from '~/utils/pageMetadata'
import type { Metadata } from 'next'
import type { Game, GameIntroduction } from '~/types/api/game'

export const generateKunMetadataTemplate = (
  game: Game,
  intro: GameIntroduction,
  nsfwAllowed: boolean
): Metadata => {
  if (game.contentLimit === 'nsfw' && !nsfwAllowed) {
    return generateNullMetadata('')
  }

  const description = kunExcerpt(kunHtmlToText(intro.introduction), 170)

  return {
    ...kunPageMetadata({
      title: getGamePageTitle(game),
      description,
      keywords: [game.name, ...game.alias],
      canonicalPath: `/${game.uniqueId}`,
      social: {
        title: game.alias.length
          ? `${game.name} | ${game.alias[0]}`
          : `${game.name}`,
        description,
        images: [
          { url: game.banner, width: 1920, height: 1080, alt: game.name }
        ],
        article: {
          publishedTime: game.created,
          modifiedTime: game.updated
        },
        card: 'summary'
      }
    }),
    authors: kunMoyuMoe.author,
    creator: game.user.name,
    publisher: game.user.name
  }
}
