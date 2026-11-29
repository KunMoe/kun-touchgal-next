'use client'

import { kunToastCustom } from '~/components/kun/toast/announcement'
import type { Toast } from 'react-hot-toast'

export const showKunSooner = (message: string) => {
  void import('./KunSoonerToast').then(({ KunSoonerToast }) => {
    kunToastCustom((t: Toast) => <KunSoonerToast message={message} t={t} />, {
      announce: message,
      position: 'bottom-center',
      duration: 5000
    })
  })
}
