import type { PatchComment } from '~/types/api/patch'
import { replaceComment } from './replaceComment'

// 把发布接口返回的评论整条写进评论树 (与 removeComment 对称); 编辑的响应走 replaceComment,
// 不走这里。树里已经有这条就替换 (发布在途时重新拉过列表), 没有才插入:
// 根评论插到最前, 回复追加到所在根评论的 reply 末尾, 所在根评论不在这一页时原样返回
export const upsertComment = (
  prev: PatchComment[],
  next: PatchComment
): PatchComment[] => {
  const replaced = replaceComment(prev, next)
  // 引用没变就是树里没有这一条
  if (replaced !== prev) {
    return replaced
  }

  const rootId = next.parentId
  if (rootId === null) {
    return [next, ...prev]
  }
  if (!prev.some((comment) => comment.id === rootId)) {
    return prev
  }
  return prev.map((comment) =>
    comment.id === rootId
      ? { ...comment, reply: [...comment.reply, next] }
      : comment
  )
}
