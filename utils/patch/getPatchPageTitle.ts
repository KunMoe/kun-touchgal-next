import type { Patch } from '~/types/api/patch'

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

export const getPatchPageTitle = (
  patch: Pick<Patch, 'alias' | 'name' | 'platform'>
) => {
  // 没有别名、或平台里既没有 windows 也没有 apk 时对应的段是空的, 不拼进去
  // (否则标题以悬空的「 | 」结尾)
  return [patch.name, patch.alias[0], getPlatformDescription(patch.platform)]
    .filter(Boolean)
    .join(' | ')
}
