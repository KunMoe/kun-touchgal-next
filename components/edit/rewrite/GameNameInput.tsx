import { Input } from '~/components/ui/Input'
import { Chip } from '~/components/ui/Chip'

interface Props {
  name: string
  onChange: (newName: string) => void
  error?: string
}

export const GameNameInput = ({ name, onChange, error }: Props) => (
  <div className="space-y-2">
    <div className="flex items-center gap-2">
      <h2 className="text-sm font-medium text-foreground">游戏名称</h2>
      <Chip size="sm" variant="flat" color="danger">
        必填
      </Chip>
    </div>
    <Input
      aria-label="游戏名称"
      isRequired
      placeholder="输入游戏名称"
      value={name}
      onChange={(e) => onChange(e.target.value)}
      isInvalid={!!error}
      errorMessage={error}
    />
  </div>
)
