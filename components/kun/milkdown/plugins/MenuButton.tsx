import { KunButton } from '~/components/ui/Button'
import { Tooltip } from '~/components/ui/Tooltip'
import { FC } from 'react'
import { LucideIcon } from 'lucide-react'

interface MenuButtonProps {
  tooltip: string
  icon: LucideIcon
  onPress: () => void
  ariaLabel: string
}

export const MenuButton: FC<MenuButtonProps> = ({
  tooltip,
  icon: Icon,
  onPress,
  ariaLabel
}) => (
  <Tooltip content={tooltip}>
    <KunButton
      isIconOnly
      variant="light"
      onPress={onPress}
      aria-label={ariaLabel}
    >
      <Icon className="size-6" />
    </KunButton>
  </Tooltip>
)
