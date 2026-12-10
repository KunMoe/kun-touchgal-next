import { Input } from '~/components/ui/Input'
import { Search } from 'lucide-react'
import { KunLoading } from '~/components/kun/Loading'
import { KunForm, KunSubmitButton } from '~/components/kun/form/KunForm'
import type { FC } from 'react'

interface SearchCompaniesProps {
  query: string
  setQuery: (value: string) => void
  handleSearch: () => void
  searching: boolean
}

export const SearchCompanies: FC<SearchCompaniesProps> = ({
  query,
  setQuery,
  handleSearch,
  searching
}) => {
  return (
    <>
      {/* 不把 handleSearch 的 Promise 交给 KunForm: 那样搜索期间图标按钮会进入在途并挡住再次搜索 */}
      <KunForm
        role="search"
        onSubmit={() => {
          handleSearch()
        }}
      >
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="可以用空格分隔您的搜索关键字"
          endContent={
            <KunSubmitButton
              isIconOnly
              variant="light"
              aria-label="搜索 Galgame 会社"
            >
              <Search />
            </KunSubmitButton>
          }
        />
      </KunForm>
      {searching && <KunLoading hint="正在搜索会社数据..." />}
    </>
  )
}
