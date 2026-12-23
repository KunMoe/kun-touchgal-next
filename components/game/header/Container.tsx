import { GameHeaderTabs } from './Tabs'
import { GameHeaderInfo } from './Info'
import { GameHeaderClientEffects } from './ClientEffects'
import { KunAutoImageViewer } from '~/components/kun/image-viewer/AutoImageViewer'
import { KunNull } from '~/components/kun/Null'
import type { Game, GameIntroduction } from '~/types/api/game'
import type { GamePurchaseLink } from '~/utils/game/purchaseLink'

interface GameHeaderProps {
  game: Game
  intro: GameIntroduction
  uid?: number
  nsfwAllowed: boolean
  // 页面在服务端拼好的购买入口 (app/[id]/page.tsx), 只下传给页头的操作栏
  purchaseLinks: GamePurchaseLink[]
}

export const GameHeaderContainer = ({
  game,
  intro,
  uid,
  nsfwAllowed,
  purchaseLinks
}: GameHeaderProps) => {
  const isNsfwBlocked = game.contentLimit === 'nsfw' && !nsfwAllowed
  // 各客户端组件必须共用同一个 game 引用, Flight 才只序列化一次. markdown 原文与
  // tags 客户端用不到: 重写页 /edit/rewrite/[uniqueId] 自己读库, 不从这里取
  const clientGame = { ...game, introduction: '', tags: [] }
  // intro.tag 只有登录用户可见 (IntroductionTab 按 uid 渲染 GameTag)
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
          <GameHeaderClientEffects
            game={clientGame}
            isNsfwBlocked={isNsfwBlocked}
          />
          <KunAutoImageViewer />

          <GameHeaderInfo game={clientGame} purchaseLinks={purchaseLinks} />

          <GameHeaderTabs
            id={game.id}
            vndbId={game.vndbId || ''}
            intro={clientIntro}
            uid={uid}
          />
        </>
      )}
    </div>
  )
}
