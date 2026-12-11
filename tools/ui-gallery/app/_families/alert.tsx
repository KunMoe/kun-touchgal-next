'use client'

import { Alert } from '~/components/ui/Alert'
import { KunButton } from '~/components/ui/Button'
import { GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

const noop = () => {}

// 可视化编辑器的「发布结果会变」提示 (components/kun/milkdown/LossyNotice.tsx): 有摘录时列出来,
// 后面恒有两个按钮
const LossyNotice = ({ excerpts }: { excerpts: string[] }) => (
  <Alert
    color="warning"
    variant="faded"
    title="可视化编辑器保存后, 这篇介绍发布出来会和现在不一样"
    description={
      excerpts.length > 0
        ? '下面这些内容它无法原样保留。现在是只读预览, 尚未改动任何内容'
        : '有内容它无法原样保留。现在是只读预览, 尚未改动任何内容'
    }
  >
    {excerpts.length > 0 && (
      <ul className="mt-2 w-full space-y-1">
        {excerpts.map((excerpt, index) => (
          <li key={index}>
            <code className="block rounded-lg bg-default-100 px-2 py-1 text-xs whitespace-pre-wrap break-all">
              {excerpt}
            </code>
          </li>
        ))}
      </ul>
    )}

    <div className="mt-3 flex flex-wrap gap-2">
      <KunButton size="sm" color="primary" variant="flat" onPress={noop}>
        去代码编辑修改
      </KunButton>
      <KunButton size="sm" color="warning" variant="flat" onPress={noop}>
        接受改写并编辑
      </KunButton>
    </div>
  </Alert>
)

// 都是 faded, 只截静态
const cases: GalleryCase[] = [
  {
    // 退订邮件通知 (components/auth/email-notice/KunEmailNoticeCard.tsx)
    id: 'a-email',
    node: (
      <Alert
        title="提示"
        description="取消之后想重新接收邮件通知, 请您登录后在用户设置页面开启"
        color="secondary"
        variant="faded"
      />
    )
  },
  {
    // 外链跳转页的公告 (components/redirect/Container.tsx): 长描述折行
    id: 'a-redirect',
    node: (
      <div className="max-w-2xl">
        <Alert
          description="下载如果出现问题请至公告中的常见问题文章寻找解决方法, 如果下载缓慢可以试试下方广告中的加速器"
          title="公告"
          color="secondary"
          variant="faded"
        />
      </div>
    )
  },
  {
    id: 'a-lossy-list',
    node: (
      <LossyNotice
        excerpts={['<details open>', '| 表头 | 带 **强调** 的单元格 |']}
      />
    )
  },
  { id: 'a-lossy-nolist', node: <LossyNotice excerpts={[]} /> }
].map((item) => ({ width: 360, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'faded', title: '调用点 (faded)', cases }
]

export const AlertFamily = () => <GalleryCells family="alert" groups={GROUPS} />
