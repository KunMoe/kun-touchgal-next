'use client'

import { useShallow } from 'zustand/react/shallow'
import { useEffect, useState } from 'react'
import {
  BookOpenText,
  Clapperboard,
  Database,
  FileText,
  Image as ImageIcon,
  Tags
} from 'lucide-react'
import { Chip } from '~/components/ui/Chip'
import { Divider } from '~/components/ui/Divider'
import { Input } from '~/components/ui/Input'
import { useCreateGameStore } from '~/store/editStore'
import { VNDBInput } from './VNDBInput'
import { VNDBRelationInput } from './VNDBRelationInput'
import { BangumiInput } from './BangumiInput'
import { SteamInput } from './SteamInput'
import { DLSiteInput } from './DLSiteInput'
import { AliasInput } from './AliasInput'
import { BannerImage } from './BannerImage'
import { PublishButton, useCreateGamePublish } from './PublishButton'
import { GameIntroduction } from './GameIntroduction'
import { GameScreenshots } from './GameScreenshots'
import { ContentLimit } from './ContentLimit'
import { DuplicateCheckButton } from './DuplicateCheckButton'
import { EditPageLayout } from '../components/EditPageLayout'
import { EditSectionCard } from '../components/EditSectionCard'
import { TagField } from '../components/TagField'
import { ReleaseDateInput } from '../components/ReleaseDateInput'
import { OfficialLinkInput } from '../components/OfficialLinkInput'
import { PvLinkInput } from '../components/PvLinkInput'
import { CompanySummary } from '../components/CompanySummary'
import { KunLoading } from '~/components/kun/Loading'
import type { CreateGameRequestData } from '~/store/editStore'
import type { EditNavSection } from '../components/EditPageLayout'

export const CreateGame = () => {
  const { data, update } = useCreateGameStore(
    useShallow((state) => ({ data: state.data, update: state.update }))
  )
  const [isStoreHydrated, setIsStoreHydrated] = useState(false)
  const [errors, setErrors] = useState<
    Partial<Record<keyof CreateGameRequestData, string>>
  >({})
  const { creating, handleSubmit } = useCreateGamePublish(setErrors)

  useEffect(() => {
    const persist = useCreateGameStore.persist
    if (!persist || persist.hasHydrated()) {
      setIsStoreHydrated(true)
      return
    }

    let cancelled = false
    const hydrateStore = async () => {
      await persist.rehydrate()
      if (!cancelled) {
        setIsStoreHydrated(true)
      }
    }

    void hydrateStore()

    return () => {
      cancelled = true
    }
  }, [])

  if (!isStoreHydrated) {
    return <KunLoading className="min-h-96" hint="正在读取本地草稿" />
  }

  const sections: EditNavSection[] = [
    {
      id: 'section-sources',
      label: '外部数据源',
      icon: <Database className="size-4" />,
      hasError: Boolean(
        errors.vndbId ||
        errors.vndbRelationId ||
        errors.bangumiId ||
        errors.steamId ||
        errors.dlsiteCode ||
        errors.officialLink
      )
    },
    {
      id: 'section-basic',
      label: '基本信息',
      icon: <FileText className="size-4" />,
      hasError: Boolean(
        errors.name || errors.released || errors.contentLimit || errors.alias
      )
    },
    {
      id: 'section-banner',
      label: '封面图片',
      icon: <ImageIcon className="size-4" />,
      hasError: Boolean(errors.banner)
    },
    {
      id: 'section-intro',
      label: '游戏介绍',
      icon: <BookOpenText className="size-4" />,
      hasError: Boolean(errors.introduction)
    },
    {
      id: 'section-media',
      label: '图片与视频',
      icon: <Clapperboard className="size-4" />,
      hasError: Boolean(errors.pvLink)
    },
    {
      id: 'section-taxonomy',
      label: '标签与会社',
      icon: <Tags className="size-4" />,
      hasError: Boolean(errors.tag)
    }
  ]

  const sidebarFooter = (
    <PublishButton onPress={handleSubmit} isPending={creating} />
  )

  return (
    <EditPageLayout
      title="创建新游戏"
      headerActions={<DuplicateCheckButton />}
      sections={sections}
      sidebarFooter={sidebarFooter}
    >
      <EditSectionCard id="section-sources">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <VNDBInput data={data} update={update} errors={errors.vndbId} />
          <VNDBRelationInput
            data={data}
            update={update}
            errors={errors.vndbRelationId}
          />
          <BangumiInput data={data} update={update} errors={errors.bangumiId} />
          <SteamInput data={data} update={update} errors={errors.steamId} />
          <DLSiteInput data={data} update={update} errors={errors.dlsiteCode} />
          <OfficialLinkInput
            value={data.officialLink}
            onChange={(officialLink) => update({ officialLink })}
            errors={errors.officialLink}
          />
        </div>
      </EditSectionCard>

      <EditSectionCard id="section-basic">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-medium text-foreground">游戏名称</h2>
            <Chip size="sm" variant="flat" color="danger">
              必填
            </Chip>
          </div>
          <Input
            aria-label="游戏名称"
            isRequired
            placeholder="输入游戏名称"
            value={data.name}
            onChange={(e) => update({ name: e.target.value })}
            isInvalid={!!errors.name}
            errorMessage={errors.name}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <ReleaseDateInput
            date={data.released}
            setDate={(date) => {
              update({ released: date })
            }}
            errors={errors.released}
          />
          <ContentLimit errors={errors.contentLimit} />
        </div>

        <Divider />

        <AliasInput errors={errors.alias} />
      </EditSectionCard>

      <EditSectionCard id="section-banner">
        <BannerImage errors={errors.banner} isLocked={creating} />
      </EditSectionCard>

      {/* EditSectionCard 使用 overflow-clip + CardBody overflow-visible, 避免成为滚动容器,
          让简介编辑器的工具栏 (milkdown/plugins/Menu.tsx) 与代码模式搜索面板可以 position: sticky 贴住视口 */}
      <EditSectionCard id="section-intro">
        <GameIntroduction errors={errors.introduction} />
      </EditSectionCard>

      <EditSectionCard id="section-media">
        <GameScreenshots isLocked={creating} />
        <Divider />
        <PvLinkInput
          value={data.pvLink}
          onChange={(pvLink) => update({ pvLink })}
          errors={errors.pvLink}
        />
      </EditSectionCard>

      <EditSectionCard id="section-taxonomy">
        <CompanySummary data={data} update={update} />
        <TagField data={data} update={update} errors={errors.tag} />
      </EditSectionCard>
    </EditPageLayout>
  )
}
