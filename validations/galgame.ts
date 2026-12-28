import * as z from 'zod'
import { kunInt, kunLimit, kunPage } from './primitives'
import {
  ALL_SUPPORTED_LANGUAGE,
  ALL_SUPPORTED_PLATFORM,
  ALL_SUPPORTED_TYPE
} from '~/constants/resource'
import {
  DEFAULT_GALGAME_FILTER_VALUE,
  DEFAULT_GALGAME_MIN_RATING_COUNT,
  DEFAULT_GALGAME_MONTH_STRING,
  DEFAULT_GALGAME_YEAR_STRING,
  GALGAME_LIST_PAGE_SIZE,
  GALGAME_SORT_FIELDS,
  GALGAME_SORT_ORDERS,
  MAX_GALGAME_FILTER_VALUES,
  MAX_GALGAME_MIN_RATING_COUNT,
  exceedsGalgameFilterLimit
} from '~/utils/galgameFilter'

// 作品列表四处入口 (/galgame、/tag、/company、/search) 共用, 各自给默认值
export const minRatingCountSchema = kunInt(
  0,
  MAX_GALGAME_MIN_RATING_COUNT,
  `最低评分人数须为 0～${MAX_GALGAME_MIN_RATING_COUNT} 的整数`
)

// 排序字段与方向的取值只来自 utils/galgameFilter.ts 的数组。方向四处入口共用; 字段 /search
// 不用这一份, 它有自己的取值表 (多一项「相关度」, 见 ./search.ts)
export const galgameSortFieldSchema = z.enum(GALGAME_SORT_FIELDS, {
  message: '请选择我们支持的排序方式'
})
export const galgameSortOrderSchema = z.enum(GALGAME_SORT_ORDERS, {
  message: '请选择我们支持的排序方向'
})

const getSupportedValueSchema = (values: string[], message: string) =>
  z
    .string()
    .min(1)
    .max(107)
    .refine((value) => values.includes(value), { message })

const getBoundedFilterStringSchema = (message: string) =>
  z
    .string()
    .max(1007)
    .refine((value) => !exceedsGalgameFilterLimit(value), { message })

export const galgameSchema = z.object({
  selectedType: getSupportedValueSchema(
    ALL_SUPPORTED_TYPE,
    '请选择我们支持的 Galgame 类型'
  ).default(DEFAULT_GALGAME_FILTER_VALUE),
  selectedLanguage: getSupportedValueSchema(
    ALL_SUPPORTED_LANGUAGE,
    '请选择我们支持的 Galgame 语言'
  ).default(DEFAULT_GALGAME_FILTER_VALUE),
  selectedPlatform: getSupportedValueSchema(
    ALL_SUPPORTED_PLATFORM,
    '请选择我们支持的 Galgame 平台'
  ).default(DEFAULT_GALGAME_FILTER_VALUE),
  sortField: galgameSortFieldSchema,
  sortOrder: galgameSortOrderSchema,
  page: kunPage(),
  limit: kunLimit(GALGAME_LIST_PAGE_SIZE),
  yearString: getBoundedFilterStringSchema(
    `您最多选择 ${MAX_GALGAME_FILTER_VALUES} 组年份`
  ).default(DEFAULT_GALGAME_YEAR_STRING),
  monthString: getBoundedFilterStringSchema(
    `您最多选择 ${MAX_GALGAME_FILTER_VALUES} 组月份`
  ).default(DEFAULT_GALGAME_MONTH_STRING),
  minRatingCount: minRatingCountSchema.default(DEFAULT_GALGAME_MIN_RATING_COUNT)
})
