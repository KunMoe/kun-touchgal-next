'use client'

import { useCallback, useState } from 'react'
import { useStore } from 'zustand'
import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import {
  createRewriteFormStore,
  isRewriteFormChanged
} from '~/store/rewriteStore'
import { useKunBeforeUnload } from '~/hooks/useKunBeforeUnload'
import { KunDualEditorProvider } from '~/components/kun/milkdown/DualEditorProvider'
import toast from 'react-hot-toast'
import { kunFetchPut } from '~/utils/kunFetch'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { gameUpdateSchema } from '~/validations/edit'
import { useRouter } from '@bprogress/next/app'
import { normalizeStringArray } from '~/utils/normalizeStringArray'
import { removeGameNameFromAlias } from '~/utils/removeGameNameFromAlias'
import { GameNameInput } from './GameNameInput'
import { AliasManager } from './AliasManager'
import { ContentLimit } from './ContentLimit'
import { RewriteGameBanner } from './RewriteGameBanner'
import { applyRewriteBannerChange } from './bannerChange'
import {
  RewriteGameScreenshots,
  useRewriteScreenshotChanges
} from './RewriteGameScreenshots'
import {
  applyRewriteScreenshotChanges,
  countRewriteScreenshotChanges
} from './screenshotChanges'
import { TagField } from '../components/TagField'
import { ReleaseDateInput } from '../components/ReleaseDateInput'
import { OfficialLinkInput } from '../components/OfficialLinkInput'
import { PvLinkInput } from '../components/PvLinkInput'
import { CompanySummary } from '../components/CompanySummary'
import { VNDBInput } from '../create/VNDBInput'
import { VNDBRelationInput } from '../create/VNDBRelationInput'
import { BangumiInput } from '../create/BangumiInput'
import { SteamInput } from '../create/SteamInput'
import { DLSiteInput } from '../create/DLSiteInput'
import type * as z from 'zod'
import type { GalgameRewriteInitial } from '~/types/api/edit'
import type { RewriteBannerChange } from './bannerChange'
import { KunButton } from '~/components/ui/Button'

type SubmitErrors = Partial<
  Record<keyof z.infer<typeof gameUpdateSchema>, string>
>

interface Props {
  initial: GalgameRewriteInitial
  // 换封面是另一项能力 (banner.edit), 由页面按会话判定; 没有它就不出封面区
  canEditBanner: boolean
}

export const RewriteGame = ({ initial, canEditBanner }: Props) => {
  const router = useRouter()
  // 表单 store 用页面读到的基线建一次, 随本组件存活。只在这里读 initial: 之后页面
  // 再下发新的基线, 也不拿它去配已经填了一半的表单 (现在的封面与现有截图例外: 它们只展示,
  // 改动另记)
  const [store] = useState(() => createRewriteFormStore(initial))
  const data = useStore(store, (state) => state.data)
  const update = useStore(store, (state) => state.update)
  const existingTags = useStore(store, (state) => state.existingTags)
  const baseFingerprint = useStore(store, (state) => state.baseFingerprint)
  const [errors, setErrors] = useState<SubmitErrors>({})

  // 还没提交的新封面与截图改动: 不在表单 store 里 (它们不进 PUT 的请求体与指纹), 提交时排在 PUT
  // 之后发出去
  const [banner, setBanner] = useState<RewriteBannerChange | null>(null)
  const [sentBanner, setSentBanner] = useState(banner)
  const screenshots = useRewriteScreenshotChanges(initial.screenshots.length)
  const [sentScreenshotChanges, setSentScreenshotChanges] = useState(
    screenshots.changes
  )

  // 表单只在内存里, 有没保存的修改时离开要先问一声
  const [savedData, setSavedData] = useState(data)
  useKunBeforeUnload(
    isRewriteFormChanged(data, savedData) ||
      (banner !== null && banner !== sentBanner) ||
      (screenshots.changes !== sentScreenshotChanges &&
        countRewriteScreenshotChanges(screenshots.changes) > 0)
  )

  const setIntroduction = useCallback(
    (introduction: string) => store.getState().update({ introduction }),
    [store]
  )

  const [rewriting, setRewriting] = useState(false)
  const handleSubmit = async () => {
    // 标签按意图提交: 现存的只报要移除的 id, 文本框里的是要新增的名字。
    // 不回传「现存标签的名字全集」: 那份名单一旦陈旧, 提交就会复活已删的标签
    const { tag, ...fields } = data
    const submitData = {
      ...fields,
      alias: removeGameNameFromAlias(data.alias, data.name),
      addTagNames: normalizeStringArray(tag),
      baseFingerprint
    }
    const result = gameUpdateSchema.safeParse(submitData)
    if (!result.success) {
      const newErrors: SubmitErrors = {}
      result.error.issues.forEach((err) => {
        if (err.path.length) {
          newErrors[err.path[0] as keyof SubmitErrors] = err.message
          toast.error(err.message)
        }
      })
      setErrors(newErrors)
      return
    } else {
      setErrors({})
    }

    setRewriting(true)

    try {
      // 刚选的图可能还在编码, 等它进了改动再取
      const screenshotChanges = await screenshots.settle()

      const res = await kunFetchPut('/edit', submitData)
      if (typeof res === 'string') {
        kunErrorHandler(res, () => undefined)
        return
      }
      // 记的是提交出去的那一份: 请求在途时又改了的仍算没保存
      setSavedData(data)

      // 新封面与截图的改动排在 PUT 之后: 表单没被收下 (校验、冲突) 时一张都不动。图片一次只能传
      // 一张, 所以这里逐个发 (先封面、再截图), 按钮保持在途。有没成的也照常跳转 (与建档页同一种
      // 处理): 留在这里的话截图区还按旧的基线显示, 再点提交会把已经成了的那几处重发一遍。回到
      // 编辑页面读到的是新的基线
      const changeCount = countRewriteScreenshotChanges(screenshotChanges)
      const steps = [
        ...(banner ? ['更换封面图片'] : []),
        ...(changeCount ? [`处理 ${changeCount} 处游戏截图的改动`] : [])
      ]
      if (steps.length) {
        toast(`游戏信息已保存, 正在${steps.join('、')} ...`)
      }
      const failures = [
        ...(await applyRewriteBannerChange(data.id, banner)),
        ...(await applyRewriteScreenshotChanges(data.id, screenshotChanges))
      ]
      setSentBanner(banner)
      setSentScreenshotChanges(screenshotChanges)
      failures.forEach((failure) => toast.error(failure))
      if (failures.length) {
        toast.error(
          `重新编辑完成, 但有 ${failures.length} 处封面或游戏截图的改动没有生效, 可以回到编辑页面重试`
        )
      } else {
        toast.success('重新编辑成功')
      }
      router.push(`/${data.uniqueId}`)
    } catch (error) {
      errorReporter(error)
    } finally {
      setRewriting(false)
    }
  }

  return (
    <div className="flex-1 w-full p-4 mx-auto">
      {/* 这张卡片与 CardBody 都不能是滚动容器: 简介编辑器的工具栏 (milkdown/plugins/Menu.tsx)
          与代码编辑的搜索面板靠 position: sticky 贴住视口, sticky 只认最近的带 overflow 的祖先。
          HeroUI 默认的 overflow-hidden 换成 overflow-clip (照样按圆角裁剪, 但不成为滚动容器),
          CardBody 默认的 overflow-y-auto 换成 overflow-visible (这里的卡片高度随内容, 本来也不滚)。
          比卡片宽的内容因此不能靠 CardBody 横向滚动, 由编辑器自己折行或滚动 (codemirror/theme.ts
          的 .cm-line, styles/editor.css 的 .ProseMirror) */}
      <Card className="w-full overflow-clip">
        <CardHeader className="flex gap-3">
          <div className="flex flex-col">
            <h1 className="text-2xl">编辑游戏信息</h1>
          </div>
        </CardHeader>
        <CardBody className="mt-4 space-y-12 overflow-visible">
          <VNDBInput data={data} update={update} errors={errors.vndbId} />
          <VNDBRelationInput
            data={data}
            update={update}
            errors={errors.vndbRelationId}
            excludeId={data.id}
          />
          <BangumiInput
            data={data}
            update={update}
            errors={errors.bangumiId}
            excludeId={data.id}
          />
          <SteamInput
            data={data}
            update={update}
            errors={errors.steamId}
            excludeId={data.id}
          />
          <DLSiteInput
            data={data}
            update={update}
            errors={errors.dlsiteCode}
            excludeId={data.id}
          />
          <OfficialLinkInput
            value={data.officialLink}
            onChange={(officialLink) => update({ officialLink })}
            errors={errors.officialLink}
          />

          <GameNameInput
            name={data.name}
            onChange={(name) => update({ name })}
            error={errors.name}
          />

          {canEditBanner && (
            <RewriteGameBanner
              current={initial.banner}
              change={banner}
              onChange={setBanner}
            />
          )}

          <div className="space-y-2">
            <h2 className="text-xl">游戏介绍 (必须)</h2>
            {errors.introduction && (
              <p className="text-xs text-danger-500">{errors.introduction}</p>
            )}
            <KunDualEditorProvider
              value={data.introduction}
              onChange={setIntroduction}
            />
          </div>

          <RewriteGameScreenshots
            existing={initial.screenshots}
            controller={screenshots}
          />

          <PvLinkInput
            value={data.pvLink}
            onChange={(pvLink) => update({ pvLink })}
            errors={errors.pvLink}
          />

          <CompanySummary data={data} update={update} />

          <AliasManager
            aliasList={data.alias}
            onChange={(alias) => update({ alias })}
            errors={errors.alias}
          />

          <ReleaseDateInput
            date={data.released}
            setDate={(date) => {
              update({ released: date })
            }}
            errors={errors.released}
          />

          <TagField
            data={data}
            update={update}
            errors={errors.addTagNames ?? errors.removeTagIds}
            existing={{
              tags: existingTags,
              removeTagIds: data.removeTagIds,
              onToggleRemove: (id) =>
                update((prev) => ({
                  removeTagIds: prev.removeTagIds.includes(id)
                    ? prev.removeTagIds.filter((item) => item !== id)
                    : [...prev.removeTagIds, id]
                }))
            }}
          />

          <ContentLimit
            contentLimit={data.contentLimit}
            onChange={(contentLimit) => update({ contentLimit })}
            errors={errors.contentLimit}
          />

          <KunButton
            color="primary"
            className="w-full mt-4"
            onPress={handleSubmit}
            isPending={rewriting}
          >
            提交
          </KunButton>
        </CardBody>
      </Card>
    </div>
  )
}
