'use client'

import { useEffect, useMemo, useRef } from 'react'
import { chain, useComboBox } from 'react-aria'
import { Button as RacButton } from 'react-aria-components'
import { useComboBoxState } from 'react-stately'
import { cn } from '~/utils/cn'
import { kunAutocompleteKeyRoute } from './autocompleteKey'
import { kunButtonRacClass } from './buttonClass'
import { ChevronDownIcon, CloseIcon } from './icons'
import { KunListItem, KunListView } from './listView'
import { KunPositionedOverlay } from './overlay/PositionedOverlay'
import {
  kunScrollShadowClass,
  kunScrollShadowStyle,
  useKunScrollOverflow
} from './ScrollShadow'
import { Spinner } from './Spinner'
import { kunFieldAriaLabel, useKunTextField } from './textField'
import { v2Slots } from './v2/engine'
import { v2Autocomplete } from './v2/autocomplete.gen'
import { v2Popover } from './v2/popover.gen'
import type { KeyboardEvent, ReactElement, ReactNode, RefObject } from 'react'
import type { ComboBoxStateOptions, Key } from 'react-stately'
import type { KunListItemProps } from './listView'

// v2 Autocomplete (@heroui/autocomplete 2.3.25 的 use-autocomplete.ts / autocomplete.tsx) 换成 react-aria
// 的 useComboBoxState / useComboBox 加冻结的 v2 表。输入框的外观与 data-* 出自 textField.tsx (与 Input 同一
// 层; 读屏属性、取值与按键由 useComboBox 给出), 列表是 listView.tsx。DOM 照 v2: 外层 base 包着一个 Input,
// 输入框后面是清除钮与展开钮, 打开时浮层里是带遮罩的滚动层与列表。子项由 react-stately 的集合按元素收集,
// 所以只能在客户端模块里用 (执法在 __tests__/server-graph-heroui.test.ts)。只收调用点用到的属性。
//
// 照 v2 保留: 获得焦点即打开 (空列表也开); 列表、选中值一变就把虚拟焦点放到已选项或第一个可选项上
// (回车 / Tab 提交的就是它); 打开时把已选项滚到列表中间; 有选中项时点输入框重新打开; 浮层与输入框外框
// 同宽; 结果超过 5 条才画遮罩; 不锁滚动; 按在两个按钮之间的空白上焦点回到输入框。
//
// 与 v2 不同处:
// - 空列表的文字是「没有结果」(v2 是英文的 No results found.)
// - 清除钮只接按压: 不再借用展开钮的 id、「显示建议」与 aria-haspopup / aria-expanded, 读屏名是「清除」;
//   没有可清除的内容时 (看不见的那段时间) 带 aria-hidden, 读屏的虚拟光标不会停在它上面
// - 浮层的对话框有名字, 与输入框同名 (v2 的对话框没有名字)
// - 列表关着时的 Esc 交给外层, 与 Select 相同 (v2 一律拦下, 外层的弹窗收不到)
// - 输入法选字时的回车与 Esc 归输入法, 不提交、不还原 (react-aria 不看选字状态, react-spectrum#11025)
// - 关着且没有结果时 v2 多画一个空的 div.hidden 只为让浮层的 ref 有着落, 这里不画 (useComboBox 读这个
//   ref 的地方都容许它为空)
//
// 两种用法, 看调用点写的是 onSelectionChange 还是 onAction (二选一):
// - 取值 (onSelectionChange, 后台按用户名筛选): 选中的项就是框的值, 以上照 v2
// - 动作 (onAction, 设置页的屏蔽标签): 选一项就执行一次动作 (写库), 框里不留选中项。v2 没有这种用法,
//   与取值不同处:
//   - 选中值受控为空: 每选一次都报 onAction (同一项解除屏蔽之后还能再选), 框里的字不换成项名, 清不清空
//     由调用点决定; 失焦与 Esc 只关列表、留下输入的字 (allowsCustomValue)
//   - Tab 只移走焦点, 不提交虚拟焦点所在的项; 列表开着而没有虚拟焦点项时回车什么也不做 (见 autocompleteKey.ts)
//   - 打字才打开 (不是获得焦点), 只在有项可选时打开、列表空了就关: 搜索中、没有结果由调用点在框外播报。
//     结果晚于打字才到时补开一次 (react-stately 只重开「因为空才关上」的列表, 从没开过的不管)
//   - 清除钮清空之后不打开列表

export const AutocompleteItem = KunListItem

interface KunAutocompleteCommonProps<T> {
  placeholder: string
  // 由调用点按输入取数, 不再按输入过滤 (react-stately 对受控的 items 本来就不过滤)。集合按 items 与
  // children 的引用重建, 重建一次虚拟焦点就回到第一项: 动作模式的调用点让两者的引用只随结果变
  items: Iterable<T>
  inputValue: string
  onInputChange: (value: string) => void
  children: (item: T) => ReactElement<KunListItemProps>
  startContent?: ReactNode
  // 展开钮换成转圈并禁用 (v2 Button 的 isLoading)
  isLoading?: boolean
  // 不可选的项 (集合的 key 是元素 key 的字符串形式)。引用同样只随内容变, 理由同 items
  disabledKeys?: Iterable<Key>
  // 选一项会打开弹窗的调用点用它在弹窗关上时把焦点还给输入框: 弹窗自己还不回来 —— useComboBox 拦下
  // react-aria 归还焦点的事件 (useSelectableCollection), 只记虚拟焦点, 不聚焦输入框, 焦点会掉到 body
  inputRef?: RefObject<HTMLInputElement | null>
  // 调用点只写裸的 fullWidth / isClearable (两者也是 v2 的缺省)
  fullWidth?: true
  isClearable?: true
}

// 取值与动作二选一 (见文件头)
type KunAutocompleteProps<T> = KunAutocompleteCommonProps<T> &
  (
    | { onSelectionChange: (key: Key | null) => void; onAction?: never }
    | { onAction: (key: Key) => void; onSelectionChange?: never }
  )

const LISTBOX_MAX_HEIGHT = 256

const POPOVER = v2Slots(v2Popover, {})

export const Autocomplete = <T extends object>({
  placeholder,
  items,
  inputValue,
  onInputChange,
  onSelectionChange,
  onAction,
  children,
  startContent,
  isLoading = false,
  disabledKeys: disabledKeysProp,
  inputRef: inputRefProp,
  fullWidth,
  isClearable
}: KunAutocompleteProps<T>) => {
  const ownInputRef = useRef<HTMLInputElement>(null)
  const inputRef = inputRefProp ?? ownInputRef
  const wrapperRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listBoxRef = useRef<HTMLUListElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const ariaProps = {
    'aria-label': kunFieldAriaLabel(false, undefined, placeholder),
    placeholder,
    validationBehavior: 'native' as const
  }
  const isAction = onAction !== undefined
  const state = useComboBoxState<T>({
    ...ariaProps,
    items,
    children: children as ComboBoxStateOptions<T>['children'],
    inputValue,
    onInputChange,
    disabledKeys: disabledKeysProp,
    ...(isAction
      ? {
          // 受控为空: react-stately 每次都当成换了选中项报出来, 也不拿项名改写受控的输入
          selectedKey: null,
          onSelectionChange: (key: Key | null) => {
            if (key !== null) {
              onAction(key)
            }
          },
          allowsCustomValue: true,
          menuTrigger: 'input' as const,
          allowsEmptyCollection: false
        }
      : {
          onSelectionChange,
          menuTrigger: 'focus' as const,
          allowsEmptyCollection: true
        })
  })
  const { inputProps, buttonProps, listBoxProps } = useComboBox(
    {
      ...ariaProps,
      // useComboBox 自己也读它: 开着它时 Esc 放行给外层
      allowsCustomValue: isAction,
      inputRef,
      buttonRef,
      listBoxRef,
      popoverRef
    },
    state
  )

  const { collection, disabledKeys, value } = state
  const hasSelection = state.selectedItems.length > 0
  const canClear = hasSelection || state.inputValue.length > 0
  // 动作模式只在有项可选时画浮层。受控的 items 为空时 react-stately 照样打开 (按 ↓、按展开钮),
  // 随后的 effect 才因为空而关上: 不拦的话空浮层会画出来, 再放一遍退场动画
  const isShown = state.isOpen && (!isAction || collection.size > 0)

  // 调用点交来的列表有没有项。列表关着时 state.collection 是关上那一刻冻结的那份, 看不出新到的结果
  const hasItems = useMemo(() => !items[Symbol.iterator]().next().done, [items])
  // 动作模式: 用户打了字、列表还没因此打开过。结果晚于打字才到时 react-stately 不会打开 (它只重开
  // 「因为空才关上」的列表), 由下面的 effect 补开一次; 开过、失焦或按了 Esc 就作废
  const awaitingItems = useRef(false)
  useEffect(() => {
    if (!isAction) {
      return
    }
    if (state.isOpen || !state.isFocused) {
      awaitingItems.current = false
      return
    }
    if (awaitingItems.current && hasItems) {
      awaitingItems.current = false
      state.open(null, 'input')
    }
  })

  // v2: react-aria 只在列表打开那一刻定虚拟焦点 (没有选中项时不落在任何项上), 结果是打开之后才到的,
  // 回车 / Tab 就提交不了。所以列表、禁用项或选中值一变, 就把它放到已选项, 没有时放到第一个可选项
  useEffect(() => {
    let key: Key | null =
      value !== null && collection.getItem(value) && !disabledKeys.has(value)
        ? value
        : collection.getFirstKey()
    while (key !== null && disabledKeys.has(key)) {
      key = collection.getKeyAfter(key)
    }
    state.selectionManager.setFocusedKey(key)
  }, [collection, disabledKeys, value])

  // v2: 打开时把已选项滚到滚动层中间
  useEffect(() => {
    const scroller = scrollRef.current
    const option = listBoxRef.current?.querySelector(
      '[aria-selected=true] [data-label=true]'
    )?.parentElement
    if (state.isOpen && scroller && option) {
      scroller.scrollTop =
        option.offsetTop -
        scroller.getBoundingClientRect().height / 2 +
        option.clientHeight / 2
      state.selectionManager.setFocusedKey(value)
    }
  }, [state.isOpen])

  const comboInputProps = {
    ...inputProps,
    // 输入法选字时的回车与 Esc、动作模式的 Tab 与没有虚拟焦点项时的回车不交给 useComboBox
    // (见 autocompleteKey.ts)
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      const route = kunAutocompleteKeyRoute(event, {
        isAction,
        isOpen: state.isOpen,
        hasFocusedItem: state.selectionManager.focusedKey !== null
      })
      if (route === 'native') {
        return
      }
      if (route === 'swallow') {
        event.preventDefault()
        return
      }
      if (event.key === 'Escape') {
        awaitingItems.current = false
      }
      const closesList = event.key === 'Escape' && state.isOpen
      inputProps.onKeyDown?.(event)
      // 关列表的那一下 Esc 到此为止, 外层的弹窗不跟着关 (与 Select 相同)。react-aria 3.54 不拦: 有选中项
      // 或框是空的时它有意放行; 其余时候它要拦, 但外面那层 useTextField 的事件被方向键那组快捷键的
      // continuePropagation 放行了。列表关着时照 react-aria 放行
      if (closesList) {
        event.stopPropagation()
      }
    },
    onChange: chain(inputProps.onChange, () => {
      if (isAction) {
        awaitingItems.current = true
      }
    }),
    // v2: 选过之后焦点还在框里时, 点一下重新打开 (获得焦点那一下本来就会打开)
    onClick: chain(inputProps.onClick, () => {
      if (!state.isOpen && hasSelection) {
        state.open()
      }
    })
  }

  const slots = v2Slots(v2Autocomplete, {
    isClearable,
    disableAnimation: false
  })
  const iconButton = { size: 'sm', variant: 'light', radius: 'full' } as const

  const end = (
    <div
      className={slots.endContentWrapper}
      // v2: 按在两个按钮之间的空白上时焦点给输入框, 也不让这次按下把焦点带走
      onPointerDown={(event) => {
        if (event.button === 0 && event.currentTarget === event.target) {
          inputRef.current?.focus()
        }
      }}
      onMouseDown={(event) => {
        if (event.button === 0 && event.currentTarget === event.target) {
          event.preventDefault()
        }
      }}
    >
      <RacButton
        excludeFromTabOrder
        preventFocusOnPress
        aria-label="清除"
        data-visible={canClear}
        // RAC 的 Button 不转发 aria-hidden, 经 render 写到 <button> 上
        render={(props) => (
          <button {...props} aria-hidden={canClear ? undefined : true} />
        )}
        className={kunButtonRacClass({
          ...iconButton,
          isIconOnly: true,
          className: slots.clearButton
        })}
        onPressStart={() => inputRef.current?.focus()}
        onPress={() => {
          if (hasSelection) {
            state.setValue(null)
          }
          state.setInputValue('')
          // 动作模式打字才打开, 清空之后也没有可选的项
          if (!isAction) {
            state.open()
          }
        }}
      >
        <CloseIcon />
      </RacButton>
      <RacButton
        {...buttonProps}
        ref={buttonRef}
        isDisabled={buttonProps.isDisabled || isLoading}
        data-open={isShown ? 'true' : undefined}
        className={kunButtonRacClass({
          ...iconButton,
          isIconOnly: true,
          isDisabled: isLoading,
          className: slots.selectorButton
        })}
      >
        {isLoading ? (
          <Spinner size="sm" color="current" />
        ) : (
          <ChevronDownIcon />
        )}
      </RacButton>
    </div>
  )

  const field = useKunTextField<HTMLInputElement>(
    {
      placeholder,
      value: state.inputValue,
      startContent,
      endContent: end,
      fullWidth,
      type: 'text',
      ref: inputRef
    },
    false,
    { inputProps: comboInputProps }
  )

  // 浮层关上后放完退场动画才卸载, 其间列表照旧画着
  const listView = (
    <KunListView
      state={state}
      options={listBoxProps}
      listRef={listBoxRef}
      emptyContent="没有结果"
      shouldHighlightOnFocus
    />
  )
  useKunScrollOverflow(scrollRef, listView, 15, collection.size > 5)

  return (
    <div className={slots.base} data-open={isShown ? 'true' : undefined}>
      <div {...field.baseProps}>
        <div data-slot="main-wrapper" className={field.slots.mainWrapper}>
          <div ref={wrapperRef} {...field.inputWrapperProps}>
            <div {...field.innerWrapperProps}>
              {startContent}
              <input {...field.fieldElementProps} />
              {end}
            </div>
          </div>
        </div>
      </div>
      <KunPositionedOverlay
        state={isShown === state.isOpen ? state : { ...state, isOpen: isShown }}
        triggerRef={wrapperRef}
        popoverRef={popoverRef}
        scrollRef={listBoxRef}
        placement="bottom"
        offset={5}
        shouldContainFocus={false}
        autoFocus={false}
        // 与输入框同名。不用 aria-labelledby 指向输入框: 被引用的输入框只算它当前的值,
        // 名字会是已经输入的文字
        aria-label={ariaProps['aria-label']}
        classNames={{
          // 与锚点同宽: RAC 把量到的锚点宽度写成定位元素上的 --trigger-width, base 继承它取宽,
          // 定位元素按内容收缩
          base: cn(POPOVER.base, 'w-(--trigger-width)'),
          content: cn(POPOVER.content, slots.popoverContent)
        }}
      >
        <div
          ref={scrollRef}
          className={cn(kunScrollShadowClass(true), slots.listboxWrapper)}
          data-orientation="vertical"
          style={{ ...kunScrollShadowStyle, maxHeight: LISTBOX_MAX_HEIGHT }}
        >
          {listView}
        </div>
      </KunPositionedOverlay>
    </div>
  )
}
