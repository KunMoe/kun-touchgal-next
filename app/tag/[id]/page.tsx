import { Suspense } from 'react'
import { TagDetailContainer } from '~/components/tag/detail/Container'
import { generateKunMetadataTemplate } from './metadata'
import { kunGetTagMetadataActions, kunGetTagPageDataActions } from './actions'
import { ErrorComponent } from '~/components/error/ErrorComponent'
import { KunNull } from '~/components/kun/Null'
import { KunBreadcrumbTitle } from '~/components/kun/BreadcrumbTitle'
import type { Metadata } from 'next'
import {
  DEFAULT_GALGAME_FILTER_VALUE,
  DEFAULT_GALGAME_MONTH_STRING,
  DEFAULT_GALGAME_SORT_FIELD,
  DEFAULT_GALGAME_SORT_ORDER,
  DEFAULT_TAG_COMPANY_MIN_RATING_COUNT,
  DEFAULT_GALGAME_YEAR_STRING,
  effectiveMinRatingCount
} from '~/utils/galgameFilter'
import { getCurrentSiteYear } from '~/utils/time'

interface Props {
  params: Promise<{ id: string }>
}

export const generateMetadata = async ({
  params
}: Props): Promise<Metadata> => {
  const { id } = await params
  const tag = await kunGetTagMetadataActions({ tagId: Number(id) })

  if (!tag || typeof tag === 'string') {
    return generateKunMetadataTemplate('标签详情')
  }

  return generateKunMetadataTemplate(tag.name)
}

export default async function Kun({ params }: Props) {
  const { id } = await params
  const tagId = Number(id)

  // 查询串不读 (站内没有生产者, 筛选只活在客户端容器里): 首屏总是默认查询的第 1 页,
  // 与容器的初始 state 一致; 存量书签里的筛选参数被忽略
  const result = await kunGetTagPageDataActions({
    tagId,
    page: 1,
    limit: 24,
    selectedType: DEFAULT_GALGAME_FILTER_VALUE,
    selectedLanguage: DEFAULT_GALGAME_FILTER_VALUE,
    selectedPlatform: DEFAULT_GALGAME_FILTER_VALUE,
    sortField: DEFAULT_GALGAME_SORT_FIELD,
    sortOrder: DEFAULT_GALGAME_SORT_ORDER,
    yearString: DEFAULT_GALGAME_YEAR_STRING,
    monthString: DEFAULT_GALGAME_MONTH_STRING,
    minRatingCount: effectiveMinRatingCount(
      DEFAULT_GALGAME_SORT_FIELD,
      DEFAULT_TAG_COMPANY_MIN_RATING_COUNT
    )
  })
  if (result === null) {
    return <KunNull message="请登录后查看标签详细信息" />
  }

  if (typeof result === 'string') {
    return <ErrorComponent error={result} />
  }

  const { tag, response } = result

  return (
    <Suspense>
      <KunBreadcrumbTitle routeKey={`/tag/${tag.id}`} title={tag.name} />
      <TagDetailContainer
        initialTag={tag}
        initialPatches={response.galgames}
        total={response.total}
        filterEndYear={getCurrentSiteYear()}
      />
    </Suspense>
  )
}
