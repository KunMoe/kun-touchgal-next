'use client'

import { Button } from '@heroui/react'
import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger
} from '~/components/ui/Dropdown'
import { KunButton } from '~/components/ui/Button'
import { Card, CardHeader } from '~/components/ui/Card'
import { ArrowDownAZ, ArrowUpAZ, ChevronDown } from 'lucide-react'
import type { SortDirection, SortOption } from './_sort'

interface Props {
  sortField: SortOption
  setSortField: (option: SortOption) => void
  sortOrder: SortDirection
  setSortOrder: (direction: SortDirection) => void
}

const sortFieldLabelMap: Record<string, string> = {
  created: '创建时间',
  download: '下载数',
  like: '点赞数'
}

export const FilterBar = ({
  sortField,
  setSortField,
  sortOrder,
  setSortOrder
}: Props) => {
  return (
    <Card className="w-full border border-content2 bg-content1/50 backdrop-blur-lg">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Dropdown>
            <DropdownTrigger>
              <Button
                variant="flat"
                className="transition-colors bg-content2/50 hover:bg-content2"
                endContent={<ChevronDown className="size-4" />}
                radius="lg"
              >
                {sortFieldLabelMap[sortField]}
              </Button>
            </DropdownTrigger>
            <DropdownMenu
              aria-label="排序选项"
              onAction={(key) => setSortField(key as SortOption)}
              className="min-w-[120px]"
            >
              <DropdownItem key="created" className="text-default-700">
                创建时间
              </DropdownItem>
              <DropdownItem key="download" className="text-default-700">
                下载数
              </DropdownItem>
              <DropdownItem key="like" className="text-default-700">
                点赞数
              </DropdownItem>
            </DropdownMenu>
          </Dropdown>

          <KunButton
            variant="flat"
            className="transition-colors bg-content2/50 hover:bg-content2"
            onPress={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
            startContent={
              sortOrder === 'asc' ? (
                <ArrowUpAZ className="size-4" />
              ) : (
                <ArrowDownAZ className="size-4" />
              )
            }
            radius="lg"
          >
            {sortOrder === 'asc' ? '升序' : '降序'}
          </KunButton>
        </div>
      </CardHeader>
    </Card>
  )
}
