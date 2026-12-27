'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useDebounce } from 'use-debounce'
import { Autocomplete, AutocompleteItem } from '~/components/ui/Autocomplete'
import { Card, CardBody, CardHeader } from '~/components/ui/Card'
import { Chip } from '~/components/ui/Chip'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { Search } from 'lucide-react'
import toast from 'react-hot-toast'
import { kunFetchDelete, kunFetchGet, kunFetchPost } from '~/utils/kunFetch'
import { useKunKeyedQuery } from '~/hooks/useKunKeyedQuery'
import { KUN_MAX_SEARCH_TERMS } from '~/utils/term/parseSearchTerms'
import { useUserStore } from '~/store/userStore'
import { patchKunUser } from '~/store/session'
import { KunListError, KunListRegion } from '~/components/kun/ListError'
import { BlockTagDialog } from '~/components/tag/BlockTagDialog'
import { BLOCK_TAG_CONFIRM_MIN_COUNT } from '~/constants/tag'
import type { Tag } from '~/types/api/tag'

interface BlockedTagsProps {
  isActive?: boolean
}

// 屏蔽名单读到了没有。没读到 (failed) 不是「没有屏蔽」: 不落到空态, 失败块写这次读取得到的原因
type BlockedTagsLoad = 'loading' | 'ready' | 'failed'

// 搜索键: 按空白拆成的词以单个空格相连 (只差空白的输入不重取), 多于上限的词丢掉 (服务端逐词匹配)
const toSearchKey = (query: string) =>
  query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, KUN_MAX_SEARCH_TERMS)
    .join(' ')

// 自动完成的集合按 items 与渲染函数的引用重建, 重建一次虚拟焦点就回到第一项: 渲染函数放在模块级,
// 没有结果时也交同一个空数组
const NO_TAGS: Tag[] = []
const renderTagOption = (tag: Tag) => (
  <AutocompleteItem
    key={tag.id}
    textValue={tag.name}
    className="min-h-11"
    endContent={
      <span className="text-xs text-default-400">{tag.count} 个游戏</span>
    }
  >
    {tag.name}
  </AutocompleteItem>
)

export const BlockedTags = ({ isActive = true }: BlockedTagsProps) => {
  const user = useUserStore((state) => state.user)
  const sessionStatus = useUserStore((state) => state.status)
  const [blockedTags, setBlockedTags] = useState<Tag[]>([])
  const [load, setLoad] = useState<BlockedTagsLoad>('loading')
  const [loadError, setLoadError] = useState('')
  const [updatingId, setUpdatingId] = useState(0)
  // 游戏较多的标签选中之后先确认。关上弹窗不清它, 下次选中时换掉
  const [tagToConfirm, setTagToConfirm] = useState<Tag | null>(null)
  const {
    isOpen: isConfirmOpen,
    onOpen: onOpenConfirm,
    onClose: onCloseConfirm
  } = useDisclosure()
  const searchInputRef = useRef<HTMLInputElement>(null)
  // 确认弹窗关上之后焦点回到搜索框, 弹窗自己还不回来 (原因见 Autocomplete 的 inputRef)。放在 effect 里:
  // 这时弹窗已经放开焦点圈子与外面的 inert
  useEffect(() => {
    if (tagToConfirm && !isConfirmOpen) {
      searchInputRef.current?.focus()
    }
  }, [isConfirmOpen])

  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery] = useDebounce(searchQuery, 300)
  const searchKey = toSearchKey(debouncedQuery)
  const hasQuery = searchQuery.trim() !== ''
  // 隐藏的页签里不取数, 列表也交空的 (自动完成随之关上)
  const tagSearch = useKunKeyedQuery({
    key: searchKey,
    enabled: isActive && searchKey !== '',
    fetch: (key) => kunFetchPost('/tag/search', { query: key.split(' ') }),
    onFailure: (message) => toast.error(message)
  })

  const syncBlockedTags = async () => {
    if (!user.uid) {
      return
    }
    setLoad('loading')
    try {
      const response = await kunFetchGet('/user/setting/blocked-tag')
      if (typeof response === 'string') {
        toast.error(response)
        setLoadError(response)
        setLoad('failed')
      } else {
        setBlockedTags(response)
        setLoad('ready')
      }
    } catch {
      toast.error('读取屏蔽标签失败, 请稍后重试')
      setLoadError('读取屏蔽标签失败, 请稍后重试')
      setLoad('failed')
    }
  }

  useEffect(() => {
    void syncBlockedTags()
  }, [user.uid])

  const handleBlockTag = async (tag: Tag) => {
    if (!user.uid || updatingId) return

    setUpdatingId(tag.id)
    try {
      const response = await kunFetchPost('/user/setting/blocked-tag', {
        tagId: tag.id
      })
      if (typeof response === 'string') {
        toast.error(response)
        return
      }

      patchKunUser({ blockedTagIds: response.blockedTagIds })
      setBlockedTags((prev) => [...prev, tag])
      onCloseConfirm()
      // 清空输入, 列表随之变空、关上; 焦点留在输入框里, 接着打字就是下一次搜索
      setSearchQuery('')
      toast.success(`已屏蔽标签「${tag.name}」`)
    } catch {
      toast.error('屏蔽标签失败, 请稍后重试')
    } finally {
      setUpdatingId(0)
    }
  }

  const handleSelectTag = (tag: Tag) => {
    if (tag.count >= BLOCK_TAG_CONFIRM_MIN_COUNT) {
      setTagToConfirm(tag)
      onOpenConfirm()
      return
    }
    void handleBlockTag(tag)
  }

  const handleUnblockTag = async (tag: Tag) => {
    if (!user.uid || updatingId) return

    setUpdatingId(tag.id)
    try {
      const response = await kunFetchDelete('/user/setting/blocked-tag', {
        tagId: tag.id
      })
      if (typeof response === 'string') {
        toast.error(response)
        return
      }

      patchKunUser({ blockedTagIds: response.blockedTagIds })
      setBlockedTags((prev) => prev.filter((item) => item.id !== tag.id))
      toast.success(`已取消屏蔽标签「${tag.name}」`)
    } catch {
      toast.error('取消屏蔽标签失败, 请稍后重试')
    } finally {
      setUpdatingId(0)
    }
  }

  // 没有 uid 时不读名单: 身份还没判定 (pending) 不下「空名单」的结论, 游客照旧按空名单显示
  const listLoad: BlockedTagsLoad = user.uid
    ? load
    : sessionStatus === 'pending'
      ? 'loading'
      : 'ready'

  // 只用属于当前键的结果 (同 GameTermEditor / Suggestion): 换键的那一帧状态机还停在旧键上, 当前键
  // 取数失败时也不沿用别的键的结果。已屏蔽的不列 (服务端按会话里的名单排除, 刚屏蔽的要靠这里)
  const isFresh = tagSearch.dataKey === searchKey
  const options = useMemo(
    () =>
      isActive && hasQuery && isFresh && tagSearch.data
        ? tagSearch.data.filter((tag) => !user.blockedTagIds.includes(tag.id))
        : NO_TAGS,
    [isActive, hasQuery, isFresh, tagSearch.data, user.blockedTagIds]
  )
  // 屏蔽 / 取消屏蔽在途时整表不可选 (集合的 key 是元素 key 的字符串形式)
  const disabledKeys = useMemo(
    () => (updatingId ? options.map((tag) => String(tag.id)) : undefined),
    [updatingId, options]
  )
  const isSearching =
    isActive &&
    hasQuery &&
    (toSearchKey(searchQuery) !== searchKey ||
      tagSearch.status === 'loading' ||
      (tagSearch.status === 'ready' && !isFresh))
  // 列表只在有项可选时打开, 搜索中与没有结果写在框下面的状态区里 (读屏照样念出来); 有结果时的条数由
  // 自动完成自己播报
  const searchStatus = isSearching
    ? '正在搜索...'
    : isActive &&
        hasQuery &&
        isFresh &&
        tagSearch.status === 'ready' &&
        !options.length
      ? '未找到可添加的相关标签'
      : ''

  return (
    <Card className="w-full overflow-hidden rounded-[22px] border border-default-200/60 bg-background text-sm shadow-[0_12px_32px_rgba(15,23,42,0.05)] dark:bg-content1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.15)]">
      <CardHeader className="flex-col items-start gap-1 px-5 pb-0 pt-5">
        <h2 className="text-xl font-semibold text-foreground">标签屏蔽</h2>
        <p className="max-w-2xl leading-6 text-default-500">
          屏蔽某个标签后，带有该标签的游戏将不会出现在公开列表中。
        </p>
      </CardHeader>

      <CardBody className="space-y-5 overflow-visible px-5 py-4">
        <div className="space-y-2">
          <div>
            <p className="font-medium text-foreground">添加屏蔽标签</p>
            <p className="mt-1 leading-6 text-default-500">
              搜索标签名称，从结果中选择即可加入屏蔽名单。
            </p>
          </div>
          <Autocomplete
            fullWidth
            isClearable
            placeholder="输入标签名称"
            startContent={<Search className="size-4 text-default-400" />}
            inputValue={searchQuery}
            onInputChange={setSearchQuery}
            isLoading={isSearching}
            items={options}
            disabledKeys={disabledKeys}
            inputRef={searchInputRef}
            onAction={(key) => {
              const tag = options.find((item) => String(item.id) === key)
              if (tag) {
                handleSelectTag(tag)
              }
            }}
          >
            {renderTagOption}
          </Autocomplete>
          <p role="status" className="min-h-4 text-xs text-default-400">
            {searchStatus}
          </p>
          {tagToConfirm && (
            <BlockTagDialog
              tag={tagToConfirm}
              isOpen={isConfirmOpen}
              onClose={onCloseConfirm}
              onConfirm={() => void handleBlockTag(tagToConfirm)}
              isPending={updatingId === tagToConfirm.id}
            />
          )}
        </div>

        <KunListRegion className="space-y-3 rounded-2xl border border-default-200 bg-default-50/70 p-4 dark:bg-default-100/10">
          <p className="font-medium text-foreground">已屏蔽标签</p>
          {listLoad === 'loading' ? (
            <p className="text-default-500">正在加载已屏蔽标签...</p>
          ) : listLoad === 'failed' ? (
            <KunListError
              message={loadError}
              onRetry={() => void syncBlockedTags()}
            />
          ) : blockedTags.length ? (
            <div className="flex flex-wrap gap-2">
              {blockedTags.map((tag) => (
                <Chip
                  key={tag.id}
                  color="danger"
                  variant="flat"
                  isDisabled={!!updatingId}
                  onClose={() => handleUnblockTag(tag)}
                >
                  {tag.name}
                </Chip>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-default-300 bg-content1/60 p-4 text-default-500">
              您暂时没有屏蔽任何标签。
            </div>
          )}
        </KunListRegion>

        <p className="leading-6 text-default-400">
          点按已屏蔽标签上的关闭按钮可取消屏蔽。
        </p>
      </CardBody>
    </Card>
  )
}
