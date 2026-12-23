import type { Game } from '~/types/api/game'

const getPlatformDescription = (platform: string[]) => {
  const hasWindows = platform.includes('windows')
  const hasAndroid = platform.includes('apk')

  if (hasWindows && hasAndroid) {
    return 'PC + 安卓'
  }
  if (hasWindows) {
    return 'PC 游戏'
  }
  if (hasAndroid) {
    return '安卓游戏'
  }

  return ''
}

export const getGamePageTitle = (
  game: Pick<Game, 'alias' | 'name' | 'platform'>
) => {
  // 没有别名、或平台里既没有 windows 也没有 apk 时对应的段是空的, 不拼进去
  // (否则标题以悬空的「 | 」结尾)
  return [game.name, game.alias[0], getPlatformDescription(game.platform)]
    .filter(Boolean)
    .join(' | ')
}
