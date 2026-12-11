'use client'

import { ExternalLink, Mail } from 'lucide-react'
import { Snippet } from '~/components/ui/Snippet'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// 带复制按钮的: 悬停 / 按下对着复制按钮 (格子里第一个可交互元素), Tab 也落在它上面。
// 复制按钮的提示 delay 1000ms: 每个状态等 1300ms 再截 (waitMs), 悬停态里才有提示。
// 点击态截「已复制」(对勾图标, 2000ms 后复原, 等的 1300ms 在这之内)
const copyable: GalleryCase[] = [
  {
    // OIDC 应用凭据 (components/admin/oidc/Container.tsx, Client ID 与 Client Secret 两处)
    id: 's-oidc',
    node: (
      <div className="space-y-1">
        <p className="text-sm text-default-500">Client ID</p>
        <Snippet symbol="" variant="flat" className="w-full">
          tg_client_9f8e7d6c5b4a3210
        </Snippet>
      </div>
    ),
    states: [...BUTTON_STATES, 'click'] as const,
    waitMs: 1300
  },
  {
    // 对象存储资源的校验码 (components/patch/resource/DownloadCard.tsx): 长串折行。
    // 只截聚焦: 复制按钮排在不折行的长串后面, 落在格子右边之外 (Snippet 横向滚动), 悬停 / 按下的截图里看不到它
    id: 's-hash',
    states: ['focus'] as const,
    node: (
      <div className="space-y-2">
        <p className="text-sm">
          BLACK3 校验码 (您可以根据此校验码校验下载文件完整性)
        </p>
        <Snippet symbol="" className="flex overflow-auto whitespace-normal">
          9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08
        </Snippet>
      </div>
    )
  }
].map((item) => ({ width: 340, ...item }))

// 不能复制的展示框: 只截静态
const display: GalleryCase[] = [
  {
    // 退订邮件通知 (components/auth/email-notice/KunEmailNoticeCard.tsx)
    id: 's-email',
    node: (
      <div className="overflow-auto">
        <Snippet
          disableCopy
          symbol=""
          size="lg"
          className="w-full overflow-auto"
          color="primary"
          copyIcon={<Mail />}
        >
          kun@touchgal.example
        </Snippet>
      </div>
    )
  },
  {
    // 外链跳转页 (components/redirect/KunRedirectCard.tsx), 地址有效时
    id: 's-redirect-primary',
    node: (
      <div className="overflow-auto">
        <Snippet
          disableCopy
          symbol=""
          size="lg"
          className="w-full overflow-auto scrollbar-hide"
          color="primary"
          copyIcon={<ExternalLink />}
        >
          https://pan.example.com/s/1a2b3c4d5e6f7g8h9i0j
        </Snippet>
      </div>
    )
  },
  {
    // 同一处, 地址无效时 (显示原始地址)
    id: 's-redirect-danger',
    node: (
      <div className="overflow-auto">
        <Snippet
          disableCopy
          symbol=""
          size="lg"
          className="w-full overflow-auto scrollbar-hide"
          color="danger"
          copyIcon={<ExternalLink />}
        >
          javascript:alert(1)//pan.example.com
        </Snippet>
      </div>
    )
  }
].map((item) => ({ width: 340, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'copy', title: '可复制', cases: copyable },
  { key: 'display', title: '只展示 (disableCopy)', cases: display }
]

export const SnippetFamily = () => (
  <GalleryCells family="snippet" groups={GROUPS} />
)
