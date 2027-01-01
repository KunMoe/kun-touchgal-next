'use client'

import { useShallow } from 'zustand/react/shallow'
import { useEffect, useState } from 'react'
import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import { Input } from '~/components/ui/Input'
import { useCreateGameStore } from '~/store/editStore'
import { VNDBInput } from './VNDBInput'
import { VNDBRelationInput } from './VNDBRelationInput'
import { BangumiInput } from './BangumiInput'
import { SteamInput } from './SteamInput'
import { DLSiteInput } from './DLSiteInput'
import { AliasInput } from './AliasInput'
import { BannerImage } from './BannerImage'
import { PublishButton } from './PublishButton'
import { GameIntroduction } from './GameIntroduction'
import { GameScreenshots } from './GameScreenshots'
import { ContentLimit } from './ContentLimit'
import { DuplicateCheckButton } from './DuplicateCheckButton'
import { TagField } from '../components/TagField'
import { ReleaseDateInput } from '../components/ReleaseDateInput'
import { OfficialLinkInput } from '../components/OfficialLinkInput'
import { PvLinkInput } from '../components/PvLinkInput'
import { CompanySummary } from '../components/CompanySummary'
import { KunLoading } from '~/components/kun/Loading'
import type { CreateGameRequestData } from '~/store/editStore'

export const CreateGame = () => {
  const { data, update } = useCreateGameStore(
    useShallow((state) => ({ data: state.data, update: state.update }))
  )
  const [isStoreHydrated, setIsStoreHydrated] = useState(false)
  const [errors, setErrors] = useState<
    Partial<Record<keyof CreateGameRequestData, string>>
  >({})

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

  return (
    <div className="w-full max-w-5xl py-4 mx-auto">
      {/* 这张卡片与 CardBody 都不能是滚动容器: 简介编辑器的工具栏 (milkdown/plugins/Menu.tsx)
          与代码编辑的搜索面板靠 position: sticky 贴住视口, sticky 只认最近的带 overflow 的祖先。
          HeroUI 默认的 overflow-hidden 换成 overflow-clip (照样按圆角裁剪, 但不成为滚动容器),
          CardBody 默认的 overflow-y-auto 换成 overflow-visible (这里的卡片高度随内容, 本来也不滚)。
          比卡片宽的内容因此不能靠 CardBody 横向滚动, 由编辑器自己折行或滚动 (codemirror/theme.ts
          的 .cm-line, styles/editor.css 的 .ProseMirror) */}
      <Card className="w-full overflow-clip">
        <CardHeader className="flex gap-3">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl shrink-0">创建新游戏</h1>
              <DuplicateCheckButton />
            </div>

            <p className="mt-2">
              游戏查重会使用 VNDB ID, VNDB Relation ID, DLsite Code
              以及游戏标题和别名进行查重
            </p>
          </div>
        </CardHeader>
        <CardBody className="mt-4 space-y-12 overflow-visible">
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

          <div className="space-y-2">
            <h2 className="text-xl">游戏名称 (必须)</h2>
            <Input
              isRequired
              variant="underlined"
              placeholder="输入游戏名称, 这会作为游戏的标题"
              value={data.name}
              onChange={(e) => update({ name: e.target.value })}
              isInvalid={!!errors.name}
              errorMessage={errors.name}
            />
          </div>

          <BannerImage errors={errors.banner} />

          <GameIntroduction errors={errors.introduction} />

          <GameScreenshots />

          <PvLinkInput
            value={data.pvLink}
            onChange={(pvLink) => update({ pvLink })}
            errors={errors.pvLink}
          />

          <AliasInput errors={errors.alias} />

          <CompanySummary data={data} update={update} />

          <ReleaseDateInput
            date={data.released}
            setDate={(date) => {
              update({ released: date })
            }}
            errors={errors.released}
          />

          <TagField data={data} update={update} errors={errors.tag} />

          <ContentLimit errors={errors.contentLimit} />

          <PublishButton setErrors={setErrors} />
        </CardBody>
      </Card>
    </div>
  )
}
