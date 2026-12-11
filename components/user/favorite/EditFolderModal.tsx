'use client'

import { useState, useTransition } from 'react'
import { Checkbox } from '~/components/ui/Checkbox'
import { Input } from '~/components/ui/Input'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { Textarea } from '~/components/ui/Textarea'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Pencil, Plus } from 'lucide-react'
import { kunFetchPost, kunFetchPut } from '~/utils/kunFetch'
import toast from 'react-hot-toast'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import type { UserFavoritePatchFolder } from '~/types/api/user'
import { KunButton } from '~/components/ui/Button'

type Props = {
  folder?: UserFavoritePatchFolder
  onActionSuccess: (folder: UserFavoritePatchFolder) => void
} & (
  | { action: 'create'; folderId?: undefined }
  | { action: 'update'; folderId: number }
)

const toFormState = (folder?: UserFavoritePatchFolder) => ({
  name: folder?.name ?? '',
  description: folder?.description ?? '',
  isPublic: !!folder?.is_public
})

export const EditFolderModal = ({
  action,
  folderId,
  folder,
  onActionSuccess
}: Props) => {
  const [isPending, startTransition] = useTransition()
  const { isOpen, onOpen, onClose } = useDisclosure()
  const [newFolder, setNewFolder] = useState(toFormState(folder))

  // 组件在外层收藏夹弹窗存活期间不重挂载, 每次打开都从当前 folder 重置,
  // 成功 / 取消后的残留状态不得带到下一次打开
  const handleOpen = () => {
    setNewFolder(toFormState(folder))
    onOpen()
  }

  const handleCreateFolder = async () => {
    startTransition(async () => {
      try {
        let res: KunResponse<UserFavoritePatchFolder> | null = null

        if (action === 'create') {
          res = await kunFetchPost('/user/profile/favorite/folder', newFolder)
        } else {
          res = await kunFetchPut('/user/profile/favorite/folder', {
            folderId,
            ...newFolder
          })
        }

        kunErrorHandler(res, (value) => {
          onActionSuccess(value)
          toast.success(
            action === 'create' ? '创建收藏文件夹成功' : '编辑收藏文件夹成功'
          )
          onClose()
        })
      } catch (error) {
        errorReporter(error)
      }
    })
  }

  return (
    <>
      <KunButton
        startContent={
          action === 'create' ? (
            <Plus className="w-4 h-4" />
          ) : (
            <Pencil className="w-4 h-4" />
          )
        }
        color="primary"
        variant="flat"
        onPress={handleOpen}
      >
        {action === 'create' ? '创建新收藏夹' : '编辑'}
      </KunButton>

      <Modal
        isOpen={isOpen}
        onClose={onClose}
        placement="center"
        scrollBehavior="inside"
      >
        <ModalContent>
          <ModalHeader>
            {action === 'create' ? '创建新收藏夹' : '编辑收藏夹'}
          </ModalHeader>
          <ModalBody className="gap-4">
            <Input
              label="名称"
              placeholder="请输入收藏夹名称"
              value={newFolder.name}
              onChange={(e) =>
                setNewFolder({ ...newFolder, name: e.target.value })
              }
            />
            <Textarea
              label="描述"
              placeholder="选填，简单描述收藏夹内容"
              value={newFolder.description}
              onChange={(e) =>
                setNewFolder({ ...newFolder, description: e.target.value })
              }
            />
            <Checkbox
              isSelected={newFolder.isPublic}
              onValueChange={(value) =>
                setNewFolder({ ...newFolder, isPublic: value })
              }
            >
              公开收藏夹
            </Checkbox>
          </ModalBody>
          <ModalFooter>
            <KunButton variant="light" onPress={onClose}>
              取消
            </KunButton>
            <KunButton
              color="primary"
              onPress={handleCreateFolder}
              isPending={isPending}
            >
              {action === 'create' ? '创建' : '更新'}
            </KunButton>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}
