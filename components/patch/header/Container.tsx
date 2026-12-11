import { PatchHeaderTabs } from './Tabs'
import { PatchHeaderInfo } from './Info'
import { PatchHeaderClientEffects } from './ClientEffects'
import { KunAutoImageViewer } from '~/components/kun/image-viewer/AutoImageViewer'
import { KunNull } from '~/components/kun/Null'
import type { Patch, PatchIntroduction } from '~/types/api/patch'
import type { PatchPurchaseLink } from '~/utils/patch/purchaseLink'

interface PatchHeaderProps {
  patch: Patch
  intro: PatchIntroduction
  uid?: number
  nsfwAllowed: boolean
  // 页面在服务端拼好的购买入口 (app/[id]/page.tsx), 只下传给页头的操作栏
  purchaseLinks: PatchPurchaseLink[]
}

export const PatchHeaderContainer = ({
  patch,
  intro,
  uid,
  nsfwAllowed,
  purchaseLinks
}: PatchHeaderProps) => {
  const isNsfwBlocked = patch.contentLimit === 'nsfw' && !nsfwAllowed
  // 各客户端组件必须共用同一个 patch 引用, Flight 才只序列化一次. markdown 原文与
  // tags 客户端用不到: 重写页 /edit/rewrite/[uniqueId] 自己读库, 不从这里取
  const clientPatch = { ...patch, introduction: '', tags: [] }
  // intro.tag 只有登录用户可见 (IntroductionTab 按 uid 渲染 PatchTag)
  const clientIntro = uid ? intro : { ...intro, tag: [] }

  return (
    <div className="relative w-full mx-auto max-w-7xl">
      {isNsfwBlocked ? (
        <KunNull
          message={
            !uid ? '请登录后查看' : '请在右上角菜单开启 NSFW 内容显示后查看'
          }
        />
      ) : (
        <>
          <PatchHeaderClientEffects
            patch={clientPatch}
            isNsfwBlocked={isNsfwBlocked}
          />
          <KunAutoImageViewer />

          <PatchHeaderInfo patch={clientPatch} purchaseLinks={purchaseLinks} />

          <PatchHeaderTabs
            id={patch.id}
            vndbId={patch.vndbId || ''}
            intro={clientIntro}
            uid={uid}
          />
        </>
      )}
    </div>
  )
}
