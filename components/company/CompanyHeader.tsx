'use client'

import { useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Plus } from 'lucide-react'
import { KunHeader } from '../kun/Header'
import { kunPreloadIntentProps } from '~/components/kun/lazy/kunLazy'
import { LazyCompanyFormModal } from './form/LazyCompanyFormModal'
import { useUserStore } from '~/store/userStore'
import { can } from '~/constants/permission'
import type { FC } from 'react'
import type { Company as CompanyType } from '~/types/api/company'

interface Props {
  setNewCompany: (company: CompanyType) => void
}

export const CompanyHeader: FC<Props> = ({ setNewCompany }) => {
  const { isOpen, onOpen, onClose } = useDisclosure()
  const user = useUserStore((state) => state.user)
  const [hasOpened, setHasOpened] = useState(false)

  return (
    <>
      <KunHeader
        name="会社列表"
        description="这里是本站 Galgame 中包含的所有会社"
        headerEndContent={
          <>
            {can(user, 'company.manage') && (
              <KunButton
                color="primary"
                onPress={() => {
                  setHasOpened(true)
                  onOpen()
                }}
                {...kunPreloadIntentProps(LazyCompanyFormModal)}
                startContent={<Plus />}
              >
                创建会社
              </KunButton>
            )}
          </>
        }
      />

      {/* 首次打开后保持挂载, 保留关闭动画 */}
      {hasOpened && (
        <LazyCompanyFormModal
          type="create"
          isOpen={isOpen}
          onClose={onClose}
          onSuccess={(newCompany) => {
            setNewCompany(newCompany)
            onClose()
          }}
        />
      )}
    </>
  )
}
