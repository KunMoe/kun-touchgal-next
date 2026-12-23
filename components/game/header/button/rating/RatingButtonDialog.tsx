'use client'

import { Modal } from '~/components/ui/Modal'
import { RatingModal } from '~/components/game/rating/RatingModal'

interface Props {
  gameId: number
  isOpen: boolean
  onClose: () => void
}

export const RatingButtonDialog = ({ gameId, isOpen, onClose }: Props) => {
  return (
    <Modal
      size="lg"
      scrollBehavior="inside"
      isOpen={isOpen}
      onClose={onClose}
      isDismissable={false}
      isKeyboardDismissDisabled={true}
    >
      <RatingModal isOpen={isOpen} onClose={onClose} gameId={gameId} />
    </Modal>
  )
}

export default RatingButtonDialog
