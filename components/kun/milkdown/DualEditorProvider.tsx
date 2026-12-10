'use client'

import { useCallback, useState } from 'react'
import dynamic from 'next/dynamic'
import { Tab, Tabs } from '~/components/ui/Tabs'
import { Code, Edit } from 'lucide-react'
import { KunEditor } from './Editor'
import { KunLoading } from '~/components/kun/Loading'

const Codemirror = dynamic(
  () => import('./codemirror/Codemirror').then((mod) => mod.Codemirror),
  {
    ssr: false,
    loading: () => <KunLoading className="min-h-48" hint="正在加载编辑器" />
  }
)

interface Props {
  // 表单里的原文, 由父组件订阅得到。不要换成渲染时现读的 getter: 那样读得到新值,
  // 全靠父组件恰好为别的原因重渲染
  value: string
  // 引用必须稳定: 它是 codemirror 初始化 effect 的依赖, 每次渲染换一个新引用会让
  // 编辑器反复重建
  onChange: (markdown: string) => void
}

// 表单里的原文归作者: 代码编辑逐字节写回, 可视化编辑器只在用户确实改了内容时才写
// (见 writeBackRule.ts)
export const KunDualEditorProvider = ({ value, onChange }: Props) => {
  const [tab, setTab] = useState<string | number>('code')

  const onCodemirrorChange = useCallback(
    (getCode: () => string) => {
      onChange(getCode())
    },
    [onChange]
  )

  const showCode = useCallback(() => setTab('code'), [])

  return (
    // 两个编辑器同一时刻只挂一个: 可视化编辑器只在挂载时读一次原文, 它活着的时候
    // 不能有别的写入者。不要改成让非活动的面板保活
    <Tabs
      aria-label="Editor options"
      size="lg"
      variant="underlined"
      destroyInactiveTabPanel
      selectedKey={tab}
      onSelectionChange={setTab}
    >
      <Tab
        key="code"
        title={
          <div className="flex items-center gap-2">
            <Code size={18} />
            <span>代码编辑</span>
          </div>
        }
      >
        <Codemirror markdown={value} onChange={onCodemirrorChange} />
      </Tab>

      <Tab
        key="editor"
        title={
          <div className="flex items-center gap-2">
            <Edit size={18} />
            <span>编辑预览</span>
          </div>
        }
      >
        <KunEditor value={value} onChange={onChange} onLeave={showCode} />
      </Tab>
    </Tabs>
  )
}
