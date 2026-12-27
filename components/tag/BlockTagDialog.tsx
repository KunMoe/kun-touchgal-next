'use client'

import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { KunButton } from '~/components/ui/Button'
import type { Tag } from '~/types/api/tag'

interface Props {
  tag: Pick<Tag, 'name' | 'count'>
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  isPending: boolean
}

// 屏蔽游戏较多的标签之前的二次确认 (门槛是 BLOCK_TAG_CONFIRM_MIN_COUNT)。请求由宿主发, 成功才关
export const BlockTagDialog = ({
  tag,
  isOpen,
  onClose,
  onConfirm,
  isPending
}: Props) => (
  <Modal isOpen={isOpen} onClose={onClose} placement="center">
    <ModalContent>
      <ModalHeader>屏蔽标签</ModalHeader>
      <ModalBody>
        <p>
          标签「{tag.name}」下有 <strong>{tag.count}</strong>{' '}
          个游戏，屏蔽之后，这些游戏都不会再出现在首页、搜索结果和各个游戏列表里。您确定要屏蔽吗？
        </p>
        <p className="text-sm text-default-500">
          之后可以在用户设置的「标签屏蔽」里取消。
        </p>
      </ModalBody>
      <ModalFooter>
        <KunButton variant="light" onPress={onClose}>
          取消
        </KunButton>
        <KunButton color="danger" onPress={onConfirm} isPending={isPending}>
          仍要屏蔽
        </KunButton>
      </ModalFooter>
    </ModalContent>
  </Modal>
)
