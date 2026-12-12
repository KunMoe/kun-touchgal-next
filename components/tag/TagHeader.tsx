'use client'

import { useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Plus } from 'lucide-react'
import { KunHeader } from '../kun/Header'
import { kunLazy, kunPreloadIntentProps } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { LazyDialogFallback } from '~/components/patch/header/LazyDialogFallback'
import { useUserStore } from '~/store/userStore'
import { can } from '~/constants/permission'
import type { Tag as TagType } from '~/types/api/tag'

// 表单连带 RHF, 只有管理员用得到, 静态导入会进每位访客的首屏.
// 首次打开后保持挂载, 保留关闭动画
const CreateTagModal = kunLazy(
  () => import('~/components/tag/CreateTagModal').then((m) => m.CreateTagModal),
  {
    fallback: <LazyDialogFallback hint="正在加载表单..." />,
    failed: kunLazyDialogFailed
  }
)

interface Props {
  setNewTag: (tag: TagType) => void
}

export const TagHeader = ({ setNewTag }: Props) => {
  const { isOpen, onOpen, onClose } = useDisclosure()
  const user = useUserStore((state) => state.user)
  const [hasOpened, setHasOpened] = useState(false)

  return (
    <>
      <KunHeader
        name="标签列表"
        description="这里是本站 Galgame 中的所有标签"
        headerEndContent={
          <>
            {can(user, 'tag.manage') && (
              <KunButton
                color="primary"
                onPress={() => {
                  setHasOpened(true)
                  onOpen()
                }}
                {...kunPreloadIntentProps(CreateTagModal)}
                startContent={<Plus />}
              >
                创建标签
              </KunButton>
            )}
          </>
        }
      />

      {hasOpened && (
        <CreateTagModal
          isOpen={isOpen}
          onClose={onClose}
          onSuccess={(newTag) => {
            setNewTag(newTag)
            onClose()
          }}
        />
      )}
    </>
  )
}
