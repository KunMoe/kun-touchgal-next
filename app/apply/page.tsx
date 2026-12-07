import { ApplyContainer } from '~/components/apply/Container'
import { redirect } from 'next/navigation'
import { kunMetadata } from './metadata'
import { kunGetActions } from './actions'
import type { Metadata } from 'next'

export const metadata: Metadata = kunMetadata

export default async function Kun() {
  const eligibility = await kunGetActions()

  if (eligibility.kind === 'creator') {
    redirect('/apply/success')
  }
  // 已经有一条待审的申请: 与刚提交完时看到的是同一页
  if (eligibility.kind === 'pending') {
    redirect('/apply/pending')
  }

  return <ApplyContainer eligibility={eligibility} />
}
