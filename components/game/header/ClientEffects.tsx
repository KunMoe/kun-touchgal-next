'use client'

import { useEffect } from 'react'
import { getGamePageTitle } from '~/utils/game/getGamePageTitle'
import { kunDocumentTitle } from '~/utils/pageMetadata'
import type { Game } from '~/types/api/game'

interface Props {
  game: Game
  isNsfwBlocked: boolean
}

export const GameHeaderClientEffects = ({ game, isNsfwBlocked }: Props) => {
  useEffect(() => {
    if (game.contentLimit !== 'nsfw') {
      return
    }

    if (isNsfwBlocked) {
      document.title = ''
      return
    }

    document.title = kunDocumentTitle(getGamePageTitle(game))
  }, [isNsfwBlocked, game])

  return null
}
