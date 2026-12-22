import type { PatchComment } from '~/types/api/patch'

// 把编辑接口返回的评论整条换进评论树: 只替换, 不插入。保存在途时可以关掉弹窗翻页,
// 应答到的时候这条评论可能已经不在这一页, 那就原样返回, 插进来会让它出现在别的页上。
// 响应与评论分页同形 (见 app/api/patch/comment/_dto.ts): 根评论的 parentId 为 null,
// 响应里的 reply 恒为空, 所以保留本地已有的回复; 回复的 parentId 是所在根评论的 id
export const replaceComment = (
  prev: PatchComment[],
  next: PatchComment
): PatchComment[] => {
  if (next.parentId === null) {
    if (!prev.some((comment) => comment.id === next.id)) {
      return prev
    }
    return prev.map((comment) =>
      comment.id === next.id ? { ...next, reply: comment.reply } : comment
    )
  }

  const root = prev.find((comment) => comment.id === next.parentId)
  if (!root?.reply.some((reply) => reply.id === next.id)) {
    return prev
  }
  return prev.map((comment) =>
    comment === root
      ? {
          ...comment,
          reply: comment.reply.map((reply) =>
            reply.id === next.id ? next : reply
          )
        }
      : comment
  )
}
