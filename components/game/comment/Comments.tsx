'use client'

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import { Pagination } from '~/components/ui/Pagination'
import { KunButton } from '~/components/ui/Button'
import { PenLine } from 'lucide-react'
import { kunFetchGet } from '~/utils/kunFetch'
import { kunScrollBehavior } from '~/utils/kunMotion'
import { PublishComment } from './PublishComment'
import { CommentItem, type CommentReplyTarget } from './CommentItem'
import { removeComment } from './removeComment'
import { upsertComment } from './upsertComment'
import {
  REPLY_LAST_PAGE,
  locateReplyViews,
  type ReplyViewMap,
  type ReplyViewState
} from './replyPagination'
import { useUserStore } from '~/store/userStore'
import { KunNull } from '~/components/kun/Null'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import toast from 'react-hot-toast'
import type { GameComment } from '~/types/api/game'
import { GAME_COMMENT_PAGE_SIZE } from '~/constants/comment'

interface Props {
  id: number
  resourceId?: number
  // 深链 ?commentId=, 由页面解析后传入; 本组件不订阅 URL, 以免随 ?tab= 等变化重渲染
  targetCommentId: number | null
}

// 高亮与回复框都按评论 id 记。只交给它所在的那一楼, 别的楼拿到 null, CommentItem 的 memo 才拦得住
const isInThread = (root: GameComment, commentId: number) =>
  root.id === commentId || root.reply.some((reply) => reply.id === commentId)

export const Comments = ({ id, resourceId, targetCommentId }: Props) => {
  const [comments, setComments] = useState<GameComment[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [replyTo, setReplyTo] = useState<CommentReplyTarget | null>(null)
  const [loading, setLoading] = useState(false)
  // 失败的那次请求带没带定位也记下来, 「重试」照原样重发
  const [failure, setFailure] = useState<{
    message: string
    locateCommentId: number | null
  } | null>(null)
  const [showEditor, setShowEditor] = useState(false)
  const [highlightedCommentId, setHighlightedCommentId] = useState<
    number | null
  >(null)
  // 各楼的楼中楼折叠 / 回复页状态; 换页重新拉取后归零
  const [replyViews, setReplyViews] = useState<ReplyViewMap>({})
  const user = useUserStore((state) => state.user)
  const requestIdRef = useRef(0)
  // 已定位过的深链 commentId: 同一 commentId 只定位一次, 之后翻页不再带 locate
  const locatedCommentIdRef = useRef<number | null>(null)
  // 定位响应跨页时由 setPage 同步页码, 数据已是该页, 紧随其后的那次拉取 effect 跳过
  const skipNextFetchRef = useRef(false)
  // 已滚动定位过的深链 commentId: 同一目标只滚一次, 否则之后翻回该页、发评论或删评论
  // 都会把页面拽回目标评论 (详情页 tab 保活后目标会一直留在 props 里)
  const scrolledCommentIdRef = useRef<number | null>(null)
  // 自己刚发出的回复: 等它随 comments 提交进 DOM 后滚到可见
  const postedReplyIdRef = useRef<number | null>(null)
  // 给 handleDeletedComment 与发布评论的回调读当前值用: 前者要跨渲染不变, 后者在请求回来之后才跑,
  // 都不能从闭包里取
  // isCurrent: 手里的列表就是当前页的 (拉取中与拉取失败时还是旧页的)
  const isCurrent = !loading && failure === null
  const latestRef = useRef({ page, comments, isCurrent })

  useLayoutEffect(() => {
    latestRef.current = { page, comments, isCurrent }
  }, [page, comments, isCurrent])

  const fetchComments = async (
    pageNum: number,
    locateCommentId: number | null = null
  ) => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    setFailure(null)
    try {
      const res = await kunFetchGet('/game/comment', {
        gameId: Number(id),
        ...(resourceId ? { resourceId } : {}),
        page: pageNum,
        limit: GAME_COMMENT_PAGE_SIZE,
        ...(locateCommentId ? { commentId: locateCommentId } : {})
      })
      if (requestId !== requestIdRef.current) {
        return
      }
      if (res && typeof res !== 'string') {
        setComments(res.comments)
        setTotal(res.total)
        // 深链指向被折叠的回复时, 直接展开到它所在的回复页, 否则定位 effect 找不到元素
        setReplyViews(
          locateCommentId ? locateReplyViews(res.comments, locateCommentId) : {}
        )
        if (res.currentPage !== pageNum) {
          skipNextFetchRef.current = true
          setPage(res.currentPage)
        }
      } else if (typeof res === 'string') {
        toast.error(res)
        setFailure({ message: res, locateCommentId })
      }
    } catch {
      if (requestId === requestIdRef.current) {
        const message = '获取评论失败, 请稍后重试'
        toast.error(message)
        setFailure({ message, locateCommentId })
      }
    } finally {
      if (requestId === requestIdRef.current) {
        // 失败也记为已定位: 深链只尝试一次, 不能劫持用户随后的手动翻页
        if (locateCommentId) {
          locatedCommentIdRef.current = locateCommentId
        }
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    const skipFetch = skipNextFetchRef.current
    skipNextFetchRef.current = false
    if (!user.uid || skipFetch) {
      return
    }
    fetchComments(
      page,
      targetCommentId && locatedCommentIdRef.current !== targetCommentId
        ? targetCommentId
        : null
    )
  }, [page, user.uid, targetCommentId])

  useEffect(() => {
    if (
      loading ||
      !targetCommentId ||
      scrolledCommentIdRef.current === targetCommentId
    ) {
      return
    }

    const targetElement = document.getElementById(`comment-${targetCommentId}`)
    if (!targetElement) {
      // 定位请求已结束而目标仍不在 DOM (请求失败、目标已删或不属于本评论区): 就此放弃。
      // 否则之后点赞、发评、删评改动 comments 时, 目标一旦恰好进了 DOM
      // (用户自己翻到它所在的回复页), 页面会被突然拽过去
      if (locatedCommentIdRef.current === targetCommentId) {
        scrolledCommentIdRef.current = targetCommentId
      }
      return
    }

    scrolledCommentIdRef.current = targetCommentId
    targetElement.scrollIntoView({
      behavior: kunScrollBehavior(),
      block: 'center'
    })
    setHighlightedCommentId(targetCommentId)
  }, [comments, loading, targetCommentId])

  // 高亮计时独立于定位 effect: 后者重跑时会提前返回, 不能靠它的 cleanup 清计时器
  useEffect(() => {
    if (highlightedCommentId === null) {
      return
    }

    const timer = window.setTimeout(() => setHighlightedCommentId(null), 3000)
    return () => window.clearTimeout(timer)
  }, [highlightedCommentId])

  useEffect(() => {
    const postedReplyId = postedReplyIdRef.current
    if (postedReplyId === null) {
      return
    }

    postedReplyIdRef.current = null
    document
      .getElementById(`comment-${postedReplyId}`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [comments])

  // 下面三个回调交给 memo 过的 CommentItem, 引用要跨渲染不变: 只用 setter 与 ref, 不读 state

  // 发布的响应与评论分页同形 (作者、所在根评论、回复了谁都由服务端给), 整条写进树里
  const handleNewComment = useCallback((newComment: GameComment) => {
    if (newComment.parentId === null) {
      setTotal((prev) => prev + 1)
    } else {
      // 新回复按时间排在楼内末尾: 展开到末页并滚到可见,
      // 否则它会落进折叠区或别的回复页, 发完就看不到
      const rootId = newComment.parentId
      setReplyViews((prev) => ({
        ...prev,
        [rootId]: { expanded: true, page: REPLY_LAST_PAGE }
      }))
      postedReplyIdRef.current = newComment.id
    }
    setComments((prev) => upsertComment(prev, newComment))
    setReplyTo(null)
  }, [])

  const handleDeletedComment = useCallback((deleted: GameComment) => {
    setComments((prev) => removeComment(prev, deleted.id))
    if (deleted.parentId !== null) {
      return
    }
    setTotal((prev) => Math.max(0, prev - 1))
    // 本页的根评论删空了且不在首页: 退回上一页由 page effect 重新拉取,
    // 否则 totalPages 降到 1 后分页控件整体隐藏, 用户困在空页。
    // 正在拉取或拉取失败说明用户已经翻走: 手里的列表还是旧页的, 不能拿它判断新页空了没有
    const { page, comments, isCurrent } = latestRef.current
    if (
      isCurrent &&
      page > 1 &&
      comments.every((comment) => comment.id === deleted.id)
    ) {
      setPage(page - 1)
    }
  }, [])

  const handleReplyViewChange = useCallback(
    (rootId: number, view: ReplyViewState) =>
      setReplyViews((prev) => ({ ...prev, [rootId]: view })),
    []
  )

  const handlePageChange = (newPage: number) => {
    setPage(newPage)
    window.scrollTo({ top: 0, behavior: kunScrollBehavior() })
  }

  const handleRetry = () => {
    const locateCommentId = failure?.locateCommentId ?? null
    // 失败时滚动定位已经放弃了这个目标, 重发定位请求前放开它
    if (locateCommentId) {
      scrolledCommentIdRef.current = null
    }
    void fetchComments(page, locateCommentId)
  }

  if (!user.uid) {
    return <KunNull message="请登录后查看评论" />
  }

  const totalPages = Math.ceil(total / GAME_COMMENT_PAGE_SIZE)

  return (
    <div className="space-y-4">
      {showEditor ? (
        <PublishComment
          gameId={id}
          resourceId={resourceId}
          receiverUsername={null}
          setNewComment={(newComment) => {
            // 当前页没读到时只接上这一条, 看上去就像全部: 重取当前页
            const { page, isCurrent } = latestRef.current
            if (isCurrent) {
              handleNewComment(newComment)
            } else {
              void fetchComments(page)
            }
            setShowEditor(false)
          }}
          onCancel={() => setShowEditor(false)}
        />
      ) : (
        <div className="flex justify-end">
          <KunButton
            color="primary"
            variant="flat"
            startContent={<PenLine className="size-4" />}
            onPress={() => setShowEditor(true)}
          >
            发布评论
          </KunButton>
        </div>
      )}

      <KunListRegion className="space-y-4">
        {loading ? (
          <KunNull message="加载中..." />
        ) : failure ? (
          <KunListError message={failure.message} onRetry={handleRetry} />
        ) : comments.length === 0 ? (
          <KunNull message="暂无评论，来发表第一条评论吧" />
        ) : (
          comments.map((comment) => (
            <CommentItem
              key={comment.id}
              gameId={id}
              resourceId={resourceId}
              comment={comment}
              highlightedCommentId={
                highlightedCommentId !== null &&
                isInThread(comment, highlightedCommentId)
                  ? highlightedCommentId
                  : null
              }
              replyTo={
                replyTo && isInThread(comment, replyTo.commentId)
                  ? replyTo
                  : null
              }
              replyView={replyViews[comment.id]}
              setComments={setComments}
              setReplyTo={setReplyTo}
              onReplyViewChange={handleReplyViewChange}
              onCreated={handleNewComment}
              onDeleted={handleDeletedComment}
            />
          ))
        )}
      </KunListRegion>

      {totalPages > 1 && (
        <div className="flex justify-center mt-4">
          <Pagination
            total={totalPages}
            page={page}
            onChange={handlePageChange}
            showControls
            isDisabled={loading}
          />
        </div>
      )}
    </div>
  )
}
