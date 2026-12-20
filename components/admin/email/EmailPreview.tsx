'use client'

import { Tab, Tabs } from '~/components/ui/Tabs'
import { Card, CardBody } from '~/components/ui/Card'
import { Code, Eye, Mail } from 'lucide-react'

interface Props {
  content: string
  previewOnly?: boolean
}

// 没有 sandbox 的 srcdoc 文档与本站同源, 粘贴进正文的脚本会以超级管理员的身份执行。
// 不给 allow-scripts 与 allow-same-origin (邮件客户端本来也不执行脚本); 放开的两项只为让邮件里
// target="_blank" 的链接点得开, 打开的页面不继承这里的限制
const EmailFrame = ({ content }: { content: string }) => (
  <iframe
    sandbox="allow-popups allow-popups-to-escape-sandbox"
    srcDoc={content}
    style={{ width: '100%', height: '500px', border: 'none' }}
    title="Email preview"
  />
)

export const EmailPreview = ({ content, previewOnly = false }: Props) => {
  if (previewOnly) {
    return <EmailFrame content={content} />
  }

  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="flex items-center gap-2 text-default-500">
          <Mail className="w-4 h-4" />
          <h3 className="text-sm font-medium">邮件预览</h3>
        </div>

        <Tabs aria-label="预览选项">
          <Tab
            key="preview"
            title={
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4" />
                <span>实时预览</span>
              </div>
            }
          >
            <div className="mt-4">
              <EmailFrame content={content} />
            </div>
          </Tab>
          <Tab
            key="source"
            title={
              <div className="flex items-center gap-2">
                <Code className="w-4 h-4" />
                <span>源代码</span>
              </div>
            }
          >
            <pre className="p-4 mt-4 overflow-auto text-sm rounded-lg bg-default-50">
              {content}
            </pre>
          </Tab>
        </Tabs>
      </CardBody>
    </Card>
  )
}
