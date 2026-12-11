'use client'

import { useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Chip } from '~/components/ui/Chip'
import { Input } from '~/components/ui/Input'
import { Plus } from 'lucide-react'
import toast from 'react-hot-toast'
import { SortableAliasChips } from '~/components/edit/components/SortableAliasChips'
import { cn } from '~/utils/cn'
import { isKunEnterKey, isKunImeEnter } from '~/utils/kunKeyboard'
import { addKunListItem } from '~/utils/kunListInput'
import type { ReactNode } from 'react'

// 列表录入 (T63): 一个输入框加一个加号, 回车或点加号把输入加进列表, 下面列出已有的项。
// 别名、官网、母品牌这类字段都用它, 不再各写一份回车处理与判重。
//
// - 值受控: values + onChange(next), 加、删、拖动排序都从 onChange 出去
// - 加一项的规则在 utils/kunListInput.ts 的 addKunListItem; 只有加成了才清空输入框,
//   重复时弹 duplicateMessage 并保留输入
// - 回车在这里只表示「加一项」: 一律先 preventDefault (外层若是 KunForm, 不让它走到隐式提交),
//   再判是不是输入法确认候选
// - draft / onDraftChange 可选: 表单提交时要把还没加进列表的残留输入并进去的, 自己持有输入框
//   的值 (提交时再调一次 addKunListItem)
// - children 渲染在输入行与列表之间, 放说明文字

type KunListInputName =
  | { label: string; 'aria-label'?: undefined }
  // 标题由外面的元素给出时不画 label, 但读屏仍要有名字
  | { label?: undefined; 'aria-label': string }

// 输入框的值要么组件自己管, 要么调用方整个接过去: 只给一半 (只有 draft 或只有 onDraftChange)
// 时显示的值与写入的值不是同一份, 输入框会卡住
type KunListInputDraft =
  | { draft: string; onDraftChange: (draft: string) => void }
  | { draft?: undefined; onDraftChange?: undefined }

export type KunListInputProps = KunListInputName &
  KunListInputDraft & {
    placeholder?: string
    values: string[]
    onChange: (next: string[]) => void
    normalize?: (raw: string) => string
    duplicateMessage: string
    // sortable: 可拖动排序的列表 (游戏别名的顺序有含义)
    display?: 'chips' | 'sortable'
    buttonVariant?: 'solid' | 'flat'
    errorMessage?: string
    children?: ReactNode
  }

export const KunListInput = ({
  label,
  'aria-label': ariaLabel,
  placeholder,
  values,
  onChange,
  normalize,
  duplicateMessage,
  display = 'chips',
  buttonVariant = 'solid',
  errorMessage,
  draft: controlledDraft,
  onDraftChange,
  children
}: KunListInputProps) => {
  const [innerDraft, setInnerDraft] = useState('')
  const draft = controlledDraft ?? innerDraft
  const setDraft = onDraftChange ?? setInnerDraft

  const add = () => {
    const result = addKunListItem(values, draft, normalize)
    if (result.ok) {
      onChange(result.next)
      setDraft('')
    } else if (result.reason === 'duplicate') {
      toast.error(duplicateMessage)
    }
  }

  const remove = (index: number) => {
    onChange(values.filter((_, i) => i !== index))
  }

  return (
    <div className="space-y-2">
      {/* 始终贴顶对齐, 有外置标签时按钮下移 28px (text-sm 行高 20px + pb-2 8px) 与输入框齐平, 下方出现错误文案也不跟着下移 */}
      <div className="flex items-start gap-2">
        <Input
          label={label}
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={draft}
          onValueChange={setDraft}
          className="flex-1"
          isInvalid={!!errorMessage}
          errorMessage={errorMessage}
          onKeyDown={(event) => {
            if (!isKunEnterKey(event)) {
              return
            }
            event.preventDefault()
            if (isKunImeEnter(event)) {
              return
            }
            add()
          }}
        />
        <KunButton
          color="primary"
          variant={buttonVariant}
          onPress={add}
          isIconOnly
          className={cn('shrink-0', label && 'mt-7')}
          aria-label={`添加${label ?? ariaLabel}`}
        >
          <Plus size={20} />
        </KunButton>
      </div>

      {children}

      {display === 'sortable' ? (
        <SortableAliasChips
          values={values}
          onReorder={onChange}
          onRemove={remove}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {values.map((item, index) => (
            <Chip key={index} onClose={() => remove(index)} variant="flat">
              {item}
            </Chip>
          ))}
        </div>
      )}
    </div>
  )
}
