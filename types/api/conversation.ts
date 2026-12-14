import type { KunIsoDate } from '~/types/date'

export interface Conversation {
  id: number
  otherUser: KunUser
  lastMessage: string
  lastMessageTime: KunIsoDate
  unreadCount: number
}

export interface PrivateMessage {
  id: number
  content: string
  isDeleted: boolean
  editedAt: KunIsoDate | null
  created: KunIsoDate
  sender: KunUser
}

export type MessageUpdateData =
  | { action: 'delete' }
  | { action: 'edit'; content: string; editedAt: KunIsoDate }
