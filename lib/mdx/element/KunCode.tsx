import { highlight } from 'sugar-high'
import React, { FC } from 'react'
import { kunInnerHtml } from '~/utils/kunInnerHtml'
import type { KunSafeHtml } from '~/types/content'

interface CodeProps extends React.HTMLAttributes<HTMLElement> {
  children: string
}

export const KunCode: FC<CodeProps> = ({ children, ...props }) => {
  // 高亮的是仓库里 MDX 文章的代码块, sugar-high 逐个 token 转义后再拼标签
  const codeHTML = highlight(children) as KunSafeHtml
  return <code dangerouslySetInnerHTML={kunInnerHtml(codeHTML)} {...props} />
}
