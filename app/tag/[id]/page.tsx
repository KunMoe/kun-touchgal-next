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
  effectiveMinRatingCount,
  getSearchParamValue,
  toNumberParam,
  type GalgameSortField,
  type GalgameSortOrder
} from '~/utils/galgameFilter'
import { getCurrentSiteYear } from '~/utils/time'

interface Props {
  params: Promise<{ id: string }>
  searchParams?: Promise<{
    page?: string | string[]
    sortField?: GalgameSortField | string[]
    sortOrder?: GalgameSortOrder | string[]
    selectedType?: string | string[]
    selectedLanguage?: string | string[]
    selectedPlatform?: string | string[]
    yearString?: string | string[]
    monthString?: string | string[]
    minRatingCount?: string | string[]
  }>
}

export const generateMetadata = async ({
  params
}: Pick<Props, 'params'>): Promise<Metadata> => {
  const { id } = await params
  const tag = await kunGetTagMetadataActions({ tagId: Number(id) })

  if (!tag || typeof tag === 'string') {
    return generateKunMetadataTemplate('标签详情')
  }

  return generateKunMetadataTemplate(tag.name)
}

export default async function Kun({ params, searchParams }: Props) {
  const { id } = await params
  const res = await searchParams
  const tagId = Number(id)
  const sortField =
    (getSearchParamValue(res?.sortField) as GalgameSortField | undefined) ||
    DEFAULT_GALGAME_SORT_FIELD
  const sortOrder =
    (getSearchParamValue(res?.sortOrder) as GalgameSortOrder | undefined) ||
    DEFAULT_GALGAME_SORT_ORDER
  const currentPage = toNumberParam(getSearchParamValue(res?.page), 1)
  const selectedType =
    getSearchParamValue(res?.selectedType) || DEFAULT_GALGAME_FILTER_VALUE
  const selectedLanguage =
    getSearchParamValue(res?.selectedLanguage) || DEFAULT_GALGAME_FILTER_VALUE
  const selectedPlatform =
    getSearchParamValue(res?.selectedPlatform) || DEFAULT_GALGAME_FILTER_VALUE
  const yearString =
    getSearchParamValue(res?.yearString) || DEFAULT_GALGAME_YEAR_STRING
  const monthString =
    getSearchParamValue(res?.monthString) || DEFAULT_GALGAME_MONTH_STRING
  const minRatingCount = effectiveMinRatingCount(
    sortField,
    toNumberParam(
      getSearchParamValue(res?.minRatingCount),
      DEFAULT_TAG_COMPANY_MIN_RATING_COUNT
    )
  )

  const result = await kunGetTagPageDataActions({
    tagId,
    page: currentPage,
    limit: 24,
    selectedType,
    selectedLanguage,
    selectedPlatform,
    sortField,
    sortOrder,
    yearString,
    monthString,
    minRatingCount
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
