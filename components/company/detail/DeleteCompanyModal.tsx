'use client'

import { useState } from 'react'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { kunFetchDelete } from '~/utils/kunFetch'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import toast from 'react-hot-toast'
import { useRouter } from '@bprogress/next/app'
import { useUserStore } from '~/store/userStore'
import { can } from '~/constants/permission'
import { Trash2 } from 'lucide-react'
import type { CompanyDetail } from '~/types/api/company'
import type { FC } from 'react'
import { KunButton } from '~/components/ui/Button'

interface Props {
  company: CompanyDetail
}

export const DeleteCompanyModal: FC<Props> = ({ company }) => {
  const router = useRouter()
  const user = useUserStore((state) => state.user)

  const { isOpen, onOpen, onClose } = useDisclosure()
  const [deleting, setDeleting] = useState(false)

  const handleDeleteCompany = async () => {
    setDeleting(true)
    const res = await kunFetchDelete('/company', {
      companyId: company.id
    })
    if (typeof res === 'string') {
      kunErrorHandler(res, () => {})
      setDeleting(false)
      return
    }
    onClose()
    router.push('/company')
    toast.success('会社删除成功')
  }

  return (
    <>
      {can(user, 'company.manage') && (
        <KunButton
          variant="flat"
          color="danger"
          onPress={onOpen}
          startContent={<Trash2 />}
        >
          删除该会社
        </KunButton>
      )}

      <Modal isOpen={isOpen} onClose={onClose} placement="center">
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">删除会社</ModalHeader>
          <ModalBody>
            <p>您确定要删除这个会社吗？该操作不可撤销</p>
            <p className="pl-4 border-l-4 border-primary-500">{company.name}</p>
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onClose}>
              取消
            </KunButton>
            <KunButton
              color="danger"
              onPress={handleDeleteCompany}
              isPending={deleting}
            >
              删除
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}
