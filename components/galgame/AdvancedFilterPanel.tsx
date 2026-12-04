'use client'

import { useMemo } from 'react'
import { Button } from '@heroui/button'
import { CardBody } from '@heroui/card'
import { Input } from '@heroui/react'
import { Divider } from '@heroui/divider'
import { Calendar, Filter } from 'lucide-react'
import {
  ALL_SUPPORTED_LANGUAGE,
  ALL_SUPPORTED_PLATFORM,
  ALL_SUPPORTED_TYPE,
  SUPPORTED_LANGUAGE_MAP,
  SUPPORTED_PLATFORM_MAP,
  SUPPORTED_TYPE_MAP
} from '~/constants/resource'
import { MAX_GALGAME_MIN_RATING_COUNT } from '~/utils/galgameFilter'
import { KunMultiSelect, KunSelect } from '~/components/ui/Select'
import type { KunSelectOption } from '~/components/ui/Select'
import type { SortField } from './_sort'

export interface AdvancedFilterPanelProps {
  selectedType: string
  setSelectedType: (types: string) => void
  sortField: SortField
  selectedLanguage: string
  setSelectedLanguage: (language: string) => void
  selectedPlatform: string
  setSelectedPlatform: (platform: string) => void
  selectedYears: string[]
  setSelectedYears: (years: string[]) => void
  selectedMonths: string[]
  setSelectedMonths: (months: string[]) => void
  minRatingCount?: number
  setMinRatingCount?: (count: number) => void
  defaultMinRatingCount: number
  endYear: number
}

const getGalgameSortYears = (endYear: number) => [
  'all',
  'future',
  'unknown',
  ...Array.from({ length: endYear - 1979 }, (_, i) => String(endYear - i))
]

const GALGAME_SORT_YEARS_MAP: Record<string, string> = {
  all: '全部年份',
  future: '未发售',
  unknown: '未知年份'
}

const GALGAME_SORT_MONTHS = [
  'all',
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12'
]

const TYPE_OPTIONS: KunSelectOption<string>[] = ALL_SUPPORTED_TYPE.map(
  (type) => ({
    value: type,
    label: SUPPORTED_TYPE_MAP[type],
    className: 'text-default-700'
  })
)

const LANGUAGE_OPTIONS: KunSelectOption<string>[] = ALL_SUPPORTED_LANGUAGE.map(
  (language) => ({
    value: language,
    label: SUPPORTED_LANGUAGE_MAP[language],
    className: 'text-default-700'
  })
)

const PLATFORM_OPTIONS: KunSelectOption<string>[] = ALL_SUPPORTED_PLATFORM.map(
  (platform) => ({
    value: platform,
    label: SUPPORTED_PLATFORM_MAP[platform],
    className: 'text-default-700'
  })
)

const MONTH_OPTIONS: KunSelectOption<string>[] = GALGAME_SORT_MONTHS.map(
  (month) => ({
    value: month,
    label: month === 'all' ? '全部月份' : month,
    className: 'text-default-700'
  })
)

export const AdvancedFilterPanel = ({
  selectedType,
  setSelectedType,
  sortField,
  selectedLanguage,
  setSelectedLanguage,
  selectedPlatform,
  setSelectedPlatform,
  selectedYears,
  setSelectedYears,
  selectedMonths,
  setSelectedMonths,
  minRatingCount,
  setMinRatingCount,
  defaultMinRatingCount,
  endYear
}: AdvancedFilterPanelProps) => {
  const yearOptions = useMemo(
    () =>
      getGalgameSortYears(endYear).map((year): KunSelectOption<string> => ({
        value: year,
        label: GALGAME_SORT_YEARS_MAP[year] ?? year,
        className: 'text-default-700',
        isDisabled: year === 'future'
      })),
    [endYear]
  )

  return (
    <>
      <Divider />
      <CardBody className="pt-3">
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <KunSelect
              label="类型筛选"
              placeholder="选择类型"
              options={TYPE_OPTIONS}
              value={selectedType}
              onValueChange={setSelectedType}
              startContent={<Filter className="size-4 text-default-400" />}
              radius="lg"
              size="sm"
            />

            <KunSelect
              label="语言筛选"
              placeholder="选择语言"
              options={LANGUAGE_OPTIONS}
              value={selectedLanguage}
              onValueChange={setSelectedLanguage}
              startContent={<Filter className="size-4 text-default-400" />}
              radius="lg"
              size="sm"
            />

            <KunSelect
              label="平台筛选"
              placeholder="选择平台"
              options={PLATFORM_OPTIONS}
              value={selectedPlatform}
              onValueChange={setSelectedPlatform}
              startContent={<Filter className="size-4 text-default-400" />}
              radius="lg"
              size="sm"
            />
          </div>

          <div className="flex flex-wrap sm:flex-nowrap gap-3">
            {/* 「全部」与具体的年份 (月份) 互斥: 刚选上「全部」就只留它, 否则把它去掉 */}
            <KunMultiSelect
              allowEmpty={false}
              label="发售年份"
              placeholder="选择年份"
              options={yearOptions}
              values={selectedYears}
              onValuesChange={(years) => {
                if (years.includes('all') && !selectedYears.includes('all')) {
                  setSelectedYears(['all'])
                  setSelectedMonths(['all'])
                } else {
                  setSelectedYears(years.filter((year) => year !== 'all'))
                }
              }}
              startContent={<Calendar className="size-4 text-default-400" />}
              radius="lg"
              size="sm"
            />

            <KunMultiSelect
              allowEmpty={false}
              label="发售月份"
              placeholder="选择月份"
              options={MONTH_OPTIONS}
              values={selectedMonths}
              onValuesChange={(months) => {
                if (months.includes('all') && !selectedMonths.includes('all')) {
                  setSelectedMonths(['all'])
                } else {
                  setSelectedMonths(months.filter((month) => month !== 'all'))
                }
              }}
              startContent={<Calendar className="size-4 text-default-400" />}
              radius="lg"
              size="sm"
              isDisabled={
                selectedYears.includes('all') ||
                selectedYears.includes('future')
              }
            />

            {setMinRatingCount && (
              <Input
                type="number"
                label="最低评分人数（仅评分排序生效）"
                placeholder={String(defaultMinRatingCount)}
                size="sm"
                value={String(minRatingCount)}
                min={0}
                max={MAX_GALGAME_MIN_RATING_COUNT}
                onValueChange={(value) => {
                  const parsed = Number(value)
                  if (Number.isNaN(parsed)) {
                    return
                  }
                  // 服务端只收 0～上限的整数, 小数或越界会让整个列表报错
                  setMinRatingCount(
                    Math.min(
                      MAX_GALGAME_MIN_RATING_COUNT,
                      Math.max(0, Math.trunc(parsed))
                    )
                  )
                }}
                isDisabled={sortField !== 'rating'}
              />
            )}

            <Button
              radius="lg"
              size="lg"
              variant="flat"
              className="text-sm ml-auto"
              onPress={() => {
                setSelectedType('all')
                setSelectedLanguage('all')
                setSelectedPlatform('all')
                setSelectedYears(['all'])
                setSelectedMonths(['all'])
                setMinRatingCount?.(defaultMinRatingCount)
              }}
            >
              重置筛选
            </Button>
          </div>
        </div>
      </CardBody>
    </>
  )
}
