import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// 没有 DOM 测试层, CommentItem 的 memo 有没有命中测不到, 只能盯住交给它的属性: 混进一个就地写的
// 函数或对象, 或者把整页的状态原样传下去, 点一次「回复」就又是整区重渲染
const readSource = (file: string) =>
  readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf-8')

const comments = readSource('../Comments.tsx')

const element = /<CommentItem\n([\s\S]*?)\n {10}\/>/.exec(comments)?.[1] ?? ''
const props = Object.fromEntries(
  [...element.matchAll(/^ {12}(\w+)=\{([\s\S]*?)\}$/gm)].map((match) => [
    match[1],
    match[2].replace(/\s+/g, ' ').trim()
  ])
)

describe('评论区按楼 memo', () => {
  it('CommentItem 是 memo 组件', () => {
    expect(readSource('../CommentItem.tsx')).toMatch(
      /^export const CommentItem = memo\(function CommentItem\(/m
    )
  })

  it('只交与本楼有关的状态, 回调都按引用传', () => {
    expect(props).toEqual({
      key: 'comment.id',
      patchId: 'id',
      resourceId: 'resourceId',
      comment: 'comment',
      highlightedCommentId:
        'highlightedCommentId !== null && isInThread(comment, highlightedCommentId) ? highlightedCommentId : null',
      replyTo:
        'replyTo && isInThread(comment, replyTo.commentId) ? replyTo : null',
      replyView: 'replyViews[comment.id]',
      setComments: 'setComments',
      setReplyTo: 'setReplyTo',
      onReplyViewChange: 'handleReplyViewChange',
      onCreated: 'handleNewComment',
      onDeleted: 'handleDeletedComment'
    })
  })

  it.each([
    'handleReplyViewChange',
    'handleNewComment',
    'handleDeletedComment'
  ])('%s 跨渲染不变', (name) => {
    const start = comments.indexOf(`  const ${name} = useCallback(`)
    expect(start, `${name} 应经 useCallback 声明`).toBeGreaterThan(-1)
    // 从声明起第一个缩进两格的收尾行就是它自己的, 依赖数组必须是空的
    const declaration = /^[\s\S]*?\n {2}(?:\}.*)?\)\n/.exec(
      comments.slice(start)
    )?.[0]
    expect(declaration).toMatch(/,\s*\[\]\s*\)\n$/)
  })
})
