import {
  SUPPORTED_LANGUAGE_MAP,
  SUPPORTED_PLATFORM_MAP,
  SUPPORTED_TYPE_MAP
} from '~/constants/resource'
import type { Game } from '~/types/api/game'

const tagClass =
  'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium'

const tagColors = {
  secondary: 'bg-secondary-100 text-secondary-600',
  primary: 'bg-primary-100 text-primary-600',
  solidPrimary: 'bg-primary text-primary-foreground'
}

interface GameHeaderProps {
  game: Game
}

// 平台 chip 按展示目标聚合: 模拟器 -> Android/iOS, APK -> Android, IPA -> iOS
const DISPLAY_PLATFORM_MAP: Record<string, string[]> = {
  windows: ['windows'],
  macos: ['macos'],
  linux: ['linux'],
  emulator: ['android', 'ios'],
  apk: ['android'],
  ipa: ['ios'],
  other: ['other']
}

const DISPLAY_PLATFORM_LABEL: Record<string, string> = {
  ...SUPPORTED_PLATFORM_MAP,
  android: 'Android',
  ios: 'iOS'
}

const resolveDisplayPlatforms = (platforms: string[]) => [
  ...new Set(platforms.flatMap((p) => DISPLAY_PLATFORM_MAP[p] ?? []))
]

// 顶部卡片类型 chip 的显示文案覆盖
const DISPLAY_TYPE_LABEL: Record<string, string> = {
  uncensored: '〇〇补丁',
  adult: '〇〇内容补丁'
}

export const Tags = ({ game }: GameHeaderProps) => {
  const displayPlatforms = resolveDisplayPlatforms(game.platform)
  const sortedLanguages = [...game.language].sort(
    (a, b) => Number(a === 'other') - Number(b === 'other')
  )

  return (
    <>
      {displayPlatforms.map((platform) => (
        <span key={platform} className={`${tagClass} ${tagColors.secondary}`}>
          {DISPLAY_PLATFORM_LABEL[platform]}
        </span>
      ))}

      {sortedLanguages.map((language) => (
        <span key={language} className={`${tagClass} ${tagColors.primary}`}>
          {SUPPORTED_LANGUAGE_MAP[language]}
        </span>
      ))}

      {game.type.map((type) => (
        <span key={type} className={`${tagClass} ${tagColors.solidPrimary}`}>
          {DISPLAY_TYPE_LABEL[type] ?? SUPPORTED_TYPE_MAP[type]}
        </span>
      ))}
    </>
  )
}
