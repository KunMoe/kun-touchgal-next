import { notFound } from 'next/navigation'
import { GALLERY_FAMILIES } from '../_families/registry'
import { GalleryReady } from '../_gallery/GalleryReady'

export default async function FamilyPage({
  params,
  searchParams
}: {
  params: Promise<{ family: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { family } = await params
  const query = await searchParams
  const Family = Object.hasOwn(GALLERY_FAMILIES, family)
    ? GALLERY_FAMILIES[family as keyof typeof GALLERY_FAMILIES]
    : null
  if (!Family) {
    notFound()
  }
  const caseId = typeof query.case === 'string' ? query.case : null
  return (
    <>
      <Family caseId={caseId} />
      <GalleryReady />
    </>
  )
}
