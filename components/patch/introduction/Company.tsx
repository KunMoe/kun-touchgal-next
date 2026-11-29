'use client'

import { type FC, useState, useTransition } from 'react'
import { Chip } from '@heroui/chip'
import { Tooltip } from '@heroui/tooltip'
import { Link } from '@heroui/link'
import { Download } from 'lucide-react'
import { Company } from '~/types/api/company'
import dynamic from 'next/dynamic'
import { useUserStore } from '~/store/userStore'
import { can } from '~/constants/permission'
import { kunFetchPost } from '~/utils/kunFetch'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'

const PatchTermEditor = dynamic(
  () => import('./term/PatchTermEditor').then((mod) => mod.PatchTermEditor),
  { ssr: false }
)

interface Props {
  patchId: number
  initialCompanies: Company[]
  vndbId: string | null
  bangumiId?: number | null
  steamId?: number | null
  dlsiteCode?: string | null
}

interface FetchCompanyResponse {
  message: string
  companies: Company[]
}

export const PatchCompany: FC<Props> = ({
  patchId,
  initialCompanies,
  vndbId,
  bangumiId,
  steamId,
  dlsiteCode
}) => {
  const [selectedCompanies, setSelectedCompanies] = useState<Company[]>(
    initialCompanies ?? []
  )
  const user = useUserStore((state) => state.user)
  const [isFetching, startTransition] = useTransition()

  const handleFetchCompanies = () => {
    startTransition(async () => {
      const response = await kunFetchPost<FetchCompanyResponse | string>(
        '/patch/introduction/company/fetch',
        { patchId }
      )

      if (typeof response === 'string') {
        toast.error(response)
        return
      }

      toast.success(response.message)
      setSelectedCompanies(response.companies)
    })
  }

  const hasExternalSource = Boolean(
    vndbId || bangumiId || steamId || dlsiteCode
  )
  const showFetchButton =
    can(user, 'company.manage') &&
    selectedCompanies.length === 0 &&
    hasExternalSource

  return (
    <div className="mt-4 space-y-4">
      <div className="flex items-center gap-2">
        <h2 className="text-2xl font-medium">所属会社</h2>

        {showFetchButton && (
          <Tooltip content="从 VNDB / Bangumi / Steam / DLsite 获取并关联会社信息">
            <KunButton
              size="sm"
              color="secondary"
              variant="flat"
              isPending={isFetching}
              onPress={handleFetchCompanies}
              startContent={!isFetching && <Download size={16} />}
            >
              获取关联会社
            </KunButton>
          </Tooltip>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {selectedCompanies.map((company) => (
          <Link
            key={company.id}
            href={`/company/${company.id}`}
            title={`${company.count} 个 Galgame 属于此会社`}
          >
            <Chip color="secondary" variant="flat">
              {company.name}
              {` +${company.count}`}
            </Chip>
          </Link>
        ))}

        {!selectedCompanies.length && (
          <Chip>{'这个 Galgame 本体暂未添加所属会社信息'}</Chip>
        )}
      </div>

      {can(user, 'company.manage') && (
        <PatchTermEditor
          patchId={patchId}
          kind="company"
          items={selectedCompanies}
          onChange={setSelectedCompanies}
        />
      )}
    </div>
  )
}
