import { GameHeaderContainer } from '~/components/game/header/Container'
import { KunBreadcrumbTitle } from '~/components/kun/BreadcrumbTitle'
import { KunJsonLd } from '~/components/kun/JsonLd'
import { generateKunMetadataTemplate } from './metadata'
import {
  kunGetDlsiteConfigActions,
  kunGetGamePageDataActions,
  kunUpdateGameViewsActions
} from './actions'
import { verifyHeaderCookie } from '~/utils/actions/verifyHeaderCookie'
import { getViewerContext } from '~/server/viewer/fromHeaders'
import { getGamePageTitle } from '~/utils/game/getGamePageTitle'
import { buildGamePurchaseLinks } from '~/utils/game/purchaseLink'
import { kunBreadcrumbJsonLd } from '~/utils/structuredData'
import { after } from 'next/server'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'

const isValidGameId = (id: string) => /^[A-Za-z0-9]{8}$/.test(id)

const isNsfwAllowed = async () =>
  (await (await getViewerContext()).visibility()).contentLimit !== 'sfw'

interface Props {
  params: Promise<{ id: string }>
}

export const generateMetadata = async ({
  params
}: Props): Promise<Metadata> => {
  const { id } = await params
  if (!isValidGameId(id)) {
    return {}
  }

  const [pageData, nsfwAllowed] = await Promise.all([
    kunGetGamePageDataActions(id),
    isNsfwAllowed()
  ])

  return generateKunMetadataTemplate(pageData.game, pageData.intro, nsfwAllowed)
}

export default async function Kun({ params }: Props) {
  const { id } = await params
  if (!isValidGameId(id)) {
    notFound()
  }

  const [pageData, payload, nsfwAllowed, dlsiteConfig] = await Promise.all([
    kunGetGamePageDataActions(id),
    verifyHeaderCookie(),
    isNsfwAllowed(),
    kunGetDlsiteConfigActions()
  ])

  after(() => kunUpdateGameViewsActions({ uniqueId: id }))

  const isNsfwBlocked = pageData.game.contentLimit === 'nsfw' && !nsfwAllowed
  // 屏蔽时标题为空: 面包屑塌缩, 结构化数据不输出, 作品名都不出现
  const breadcrumbTitle = isNsfwBlocked ? '' : getGamePageTitle(pageData.game)
  const pathname = `/${pageData.game.uniqueId}`

  return (
    <div className="container pt-4 pb-6 mx-auto space-y-6">
      <KunJsonLd data={kunBreadcrumbJsonLd(pathname, breadcrumbTitle)} />
      <KunBreadcrumbTitle routeKey={pathname} title={breadcrumbTitle} />
      <GameHeaderContainer
        game={pageData.game}
        intro={pageData.intro}
        uid={payload?.uid}
        nsfwAllowed={nsfwAllowed}
        purchaseLinks={buildGamePurchaseLinks(pageData.game, dlsiteConfig)}
      />
    </div>
  )
}
