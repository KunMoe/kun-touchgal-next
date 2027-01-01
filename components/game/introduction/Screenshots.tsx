import { gameScreenshotThumbUrl } from '~/utils/imageVariant'
import type { GameScreenshot } from '~/types/api/game'

interface Props {
  screenshots: GameScreenshot[]
}

// 「游戏截图」模块, 只展示。增删在重写页 (components/edit/rewrite/RewriteGameScreenshots.tsx), 随表单提交;
// 作品页上没有管理入口; 没有截图的游戏由页签不渲染这个模块
export const GameScreenshots = ({ screenshots }: Props) => {
  return (
    <div className="mt-4 space-y-4">
      <h2 className="pt-8 mt-12 text-2xl border-t border-default-200">
        游戏截图
      </h2>

      {/* data-kun-lightbox: 页面级灯箱 (KunAutoImageViewer) 认领这里面的图片。格子里显示小图,
          点开看 url 指的大图, 由图片上的 data-kun-lightbox-src 告诉灯箱 */}
      <ul
        data-kun-lightbox=""
        className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
      >
        {screenshots.map((screenshot, index) => (
          <li
            key={screenshot.id}
            className="overflow-hidden rounded-lg bg-default-100 aspect-video"
          >
            <img
              src={gameScreenshotThumbUrl(screenshot.url)}
              data-kun-lightbox-src={screenshot.url}
              alt={`游戏截图 ${index + 1}`}
              loading="lazy"
              decoding="async"
              className="object-contain size-full"
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
