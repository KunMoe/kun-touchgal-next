import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  chain,
  mergeProps,
  mergeRefs,
  useFocusRing,
  useFocusWithin,
  useHover,
  useTextField
} from 'react-aria'
import { cn } from '~/utils/cn'
import { isKunImeKey } from '~/utils/kunKeyboard'
import { v2Slots } from './v2/engine'
import { v2Input } from './v2/input.gen'
import type {
  ChangeEvent,
  ClipboardEvent,
  FocusEvent,
  HTMLAttributes,
  InputHTMLAttributes,
  KeyboardEvent,
  ReactNode,
  Ref,
  RefObject
} from 'react'
import type { AriaTextFieldOptions } from 'react-aria'

// Input / Textarea 共用的一层: 行为取 react-aria 的 hook (useTextField、useFocusRing、useHover、
// useFocusWithin, 与 v2 的 use-input.ts 是同一组), 外观取冻结的 v2 input 表 (无后缀口味: 这里自己写
// v2 的 data-hover / data-focus / data-filled 等属性, 表里的类名原样生效)。DOM 结构与 data-* 照抄
// v2 的 use-input.ts / input.tsx / textarea.tsx。
//
// 不用 react-aria-components 的 TextField: 它总把 value 经 context 压到 <input> 上, react-hook-form
// 的 register() (非受控, 值在 DOM 里、经 ref 直接写) 因此出错: 默认值不显示, reset() / setValue()
// 之后画面与表单值对不上。这里在非受控时删掉 inputProps.value, 值归 DOM。
//
// 所有者裁定: 标签一律画在框外上方, 不再有框内标签与浮动标签。v2 的落点规则是 label 缺省为 inside、
// 没有 label 时 inside 退成 outside; 现在有 label 的一律按 outside-top, 没有 label 的照旧是 outside
// (与今天逐字相同)。所以调用点不收 labelPlacement。逐种情形取的 v2 落点:
//   有 label × 单行 (Input)    → outside-top
//   有 label × 多行 (Textarea) → outside-top, 输入框外层另加 py-2 (理由见 multilineLabelWrapper)
//   无 label × 单行 (Input)    → outside (与今天相同)
//   无 label × 多行 (Textarea) → outside (与今天相同; 表里 outside + 多行本来就带 py-2)
// 有 label 的单行与多行用同一组标签类 (text-foreground、pb-2), 同一张表单里的标签看起来一样

// 调用点能写的属性在 Input.tsx / Textarea.tsx 各自的类型里, 只列调用点用到的。外观属性 (variant、size)
// 只收用到的取值: 没用到的取值没在对照页上对过 v2。原样落到 DOM 上的属性用 DOM 自己的类型
export interface KunTextFieldProps<E extends FieldElement> {
  label?: ReactNode
  'aria-label'?: string
  placeholder?: string
  // 有 value 这个键即受控 (含 Controller 的 {...field}); 没有时非受控, 值归 DOM (register())
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  onChange?: (event: ChangeEvent<E>) => void
  onBlur?: (event: FocusEvent<E>) => void
  onKeyDown?: (event: KeyboardEvent<E>) => void
  errorMessage?: ReactNode
  isInvalid?: boolean
  isRequired?: boolean
  // react-hook-form 的 Controller 在表单或字段禁用时给 {...field} 带上 disabled: 按 isDisabled 处理
  disabled?: boolean
  name?: string
  autoComplete?: string
  maxLength?: number
  className?: string
  // 调用点只改输入框的底色
  classNames?: { inputWrapper?: string }
  ref?: Ref<E>
}

// 只有 Input 的调用点用到的部分。这一层照样处理, Textarea 的类型不收
export interface KunTextFieldInputOnly<E extends FieldElement> {
  id?: string
  type?: string
  description?: ReactNode
  isDisabled?: boolean
  isReadOnly?: boolean
  // 原生的 readOnly: 只读, 但不带 data-readonly / aria-readonly (v2 原样落到 DOM)
  readOnly?: boolean
  isClearable?: boolean
  onClear?: () => void
  startContent?: ReactNode
  endContent?: ReactNode
  size?: 'sm'
  variant?: 'bordered' | 'underlined'
  // 调用点只写裸的 fullWidth (也是缺省值)
  fullWidth?: true
  autoFocus?: boolean
  autoCapitalize?: HTMLAttributes<E>['autoCapitalize']
  autoCorrect?: HTMLAttributes<E>['autoCorrect']
  spellCheck?: HTMLAttributes<E>['spellCheck']
  inputMode?: HTMLAttributes<E>['inputMode']
  min?: number | string
  max?: number | string
  accept?: string
  onFocus?: (event: FocusEvent<E>) => void
  onPaste?: (event: ClipboardEvent<E>) => void
}

type FieldElement = HTMLInputElement | HTMLTextAreaElement

// 只给 Autocomplete 的输入框用: 输入框的读屏属性、取值与按键由 useComboBox 给出 (它内部同样调
// useTextField, 再叠上 combobox 的角色与方向键), 这一层只出外观与 v2 的 data-*。这时自己那次
// useTextField 不接 DOM (不挂表单重置与校验的监听, 那两样已由 useComboBox 挂上), 它算出的输入框属性
// 整个换成这里给的
export interface KunTextFieldExternal {
  inputProps: InputHTMLAttributes<HTMLInputElement>
}

const dataAttr = (condition: unknown) => (condition ? 'true' : undefined)

// 落点只剩两种 (理由见文件头)
export const kunFieldPlacement = (hasLabel: boolean) =>
  hasLabel ? ('outside-top' as const) : ('outside' as const)

// 有 label 的多行框: v2 表里给多行输入框外层加 py-2 的复合规则只列了 outside / outside-left, 2.8 才加的
// outside-top 没有对应的多行规则 (按上游遗漏处理, 不当作设计)。不补的话框高等于文字高, 文字贴着框的
// 上下沿。这里照表里给 outside 的那一条补上同一个类, 框与今天每个多行输入框一样
const multilineLabelWrapper = 'py-2'

// v2 的 safeAriaLabel: 没有 label 时读屏名依次取 aria-label、placeholder, 都没有时是一个空格
// (react-aria 因此不报缺少可访问名称; 与 v2 相同)
export const kunFieldAriaLabel = (
  hasLabel: boolean,
  ariaLabel: string | undefined,
  placeholder: string | undefined
) => (hasLabel ? ariaLabel : ariaLabel || placeholder || ' ')

// 非受控时清空: 走原生 setter 再发一个冒泡的 input 事件, 与用户删光一样经过 React 的 onChange,
// register() 的处理函数也看得到
const writeNativeValue = (element: FieldElement, next: string) => {
  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(element, next)
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

export const useKunTextField = <E extends FieldElement>(
  props: KunTextFieldProps<E> & KunTextFieldInputOnly<E>,
  isMultiline: boolean,
  external?: KunTextFieldExternal
) => {
  const {
    label,
    placeholder,
    description,
    errorMessage,
    onValueChange,
    onChange,
    onClear,
    startContent,
    endContent,
    type,
    isReadOnly
  } = props
  const isDisabled = !!(props.isDisabled || props.disabled)
  const isFile = type === 'file'
  const hasLabel = !!label
  const hasPlaceholder = !!placeholder
  const hasStartContent = !!startContent

  const domRef = useRef<E>(null)
  const detachedRef = useRef<HTMLInputElement>(null)
  const ref = useMemo(() => mergeRefs(domRef, props.ref), [props.ref])

  // 受控与否按「有没有 value 这个键」判断: Controller 的 field 总带着 value (可能是 undefined)
  const isControlled = 'value' in props && !isFile
  const [innerValue, setInnerValue] = useState(props.defaultValue ?? '')
  const value = isControlled ? (props.value ?? '') : innerValue

  // 与 v2 的 useControlledState 一样, 值变了 (打字、清除、Esc) 就调 onValueChange
  const setValue = (next: string) => {
    if (!isControlled) {
      setInnerValue(next)
    }
    onValueChange?.(next ?? '')
  }

  // 非受控: react-hook-form 经 ref 直接写 DOM (登记时的默认值、reset()、setValue()), 不发事件。
  // 每次提交后从 DOM 取回, data-filled / data-has-value 才跟得上 (v2 只在挂载时取一次)
  useLayoutEffect(() => {
    const element = domRef.current
    if (!isControlled && !isFile && element && element.value !== innerValue) {
      setInnerValue(element.value)
    }
  })

  const [isFocusWithin, setFocusWithin] = useState(false)

  const {
    labelProps,
    inputProps,
    descriptionProps,
    errorMessageProps,
    isInvalid,
    validationErrors
  } = useTextField(
    {
      id: props.id,
      label,
      description,
      errorMessage,
      'aria-label': kunFieldAriaLabel(
        hasLabel,
        props['aria-label'],
        placeholder
      ),
      placeholder,
      isInvalid: props.isInvalid,
      isRequired: props.isRequired,
      isDisabled,
      isReadOnly,
      // v2 没有 Form 上下文时取 native (浏览器的约束校验与 required 属性)
      validationBehavior: 'native',
      value,
      defaultValue: props.defaultValue,
      onChange: setValue,
      type,
      name: props.name,
      autoComplete: props.autoComplete,
      autoCapitalize: props.autoCapitalize,
      autoCorrect: props.autoCorrect,
      spellCheck: props.spellCheck,
      inputMode: props.inputMode,
      maxLength: props.maxLength,
      autoFocus: props.autoFocus,
      // 交给 react-aria 的 useFocusable / useKeyboard, 与 v2 相同: onKeyDown 收到的是包过一层的事件,
      // 按键默认不再冒泡 (要冒泡时调 continuePropagation)
      onFocus: props.onFocus,
      onBlur: props.onBlur,
      onKeyDown: props.onKeyDown,
      onPaste: props.onPaste,
      inputElementType: isMultiline ? 'textarea' : 'input'
    } as AriaTextFieldOptions<'input'>,
    external ? detachedRef : (domRef as RefObject<HTMLInputElement | null>)
  )

  const fieldProps: Record<string, unknown> = {
    ...(external ? external.inputProps : inputProps)
  }
  if (!isControlled) {
    // 值归 DOM: 不渲染 value, 只给初值 (register() 不带初值, 由它经 ref 写进去)
    delete fieldProps.value
    if (!isFile) {
      fieldProps.defaultValue = props.defaultValue
    }
  }
  if (isFile) {
    // 文件框的值只能由浏览器写, 与 v2 一样不接 react-aria 的 onChange
    delete fieldProps.onChange
  }

  const { isFocusVisible, isFocused, focusProps } = useFocusRing({
    autoFocus: props.autoFocus,
    isTextInput: true
  })
  // 经 autoFocus 得到的焦点: v2 的 useFocusRing (react-aria 3.20) 拿 autoFocus 给「焦点可见」定初值, 之后
  // 只有按下指针 (鼠标 / 触屏) 才撤掉; 3.54 改成获得焦点时按当前输入方式重算, 用鼠标点出来的自动聚焦
  // (翻页框: 点「页 / 总页数」之后挂载) 就没有焦点环了。界面没有明显更好就保留 (所有者的规则), 所以照 v2:
  // 自动聚焦的框一直画焦点环, 直到失焦或在这个框上按下指针
  const [isAutoFocusRing, setAutoFocusRing] = useState(!!props.autoFocus)
  const endAutoFocusRing = () => setAutoFocusRing(false)
  const showFocusRing = isFocusVisible || (isAutoFocusRing && isFocused)
  const { isHovered, hoverProps } = useHover({ isDisabled })
  const { isHovered: isLabelHovered, hoverProps: labelHoverProps } = useHover({
    isDisabled
  })
  const { focusWithinProps } = useFocusWithin({
    onFocusWithinChange: setFocusWithin
  })

  const isClearable = !!onClear || !!props.isClearable
  const errorText = errorMessage || validationErrors.join(' ')
  const hasHelper = !!description || !!errorText
  const isFilled = value !== ''
  const isFilledWithin = isFilled || isFocusWithin
  const isPlaceholderShown = hasPlaceholder && value === ''
  const isHoveredAny = isHovered || isLabelHovered

  const slots = v2Slots(v2Input, {
    variant: props.variant,
    size: props.size,
    fullWidth: props.fullWidth,
    isDisabled,
    isRequired: props.isRequired,
    isInvalid,
    isClearable,
    isMultiline,
    labelPlacement: kunFieldPlacement(hasLabel),
    disableAnimation: false
  })

  const clear = () => {
    const element = domRef.current
    if (isControlled) {
      setValue('')
    } else if (element) {
      writeNativeValue(element, '')
    }
    onClear?.()
  }

  // v2: Esc 清空可清除的框。输入法选字时按 Esc 是撤销候选, 不动值 (v2 不看这一点, 整框都清掉)。
  // 选字中的判定经 isKunImeKey: Safari 送到这里时 isComposing 已复位, 只剩 keyCode 229
  const handleKeyDown = (event: KeyboardEvent<E>) => {
    if (
      event.key === 'Escape' &&
      !isKunImeKey(event) &&
      value &&
      isClearable &&
      !isReadOnly
    ) {
      clear()
    }
  }

  const focusField = (event: {
    currentTarget: EventTarget
    target: EventTarget
  }) => {
    if (domRef.current && event.currentTarget === event.target) {
      domRef.current.focus()
    }
  }

  const baseProps = {
    'data-slot': 'base',
    className: cn(slots.base, props.className),
    'data-filled': dataAttr(
      isFilled ||
        hasPlaceholder ||
        hasStartContent ||
        isPlaceholderShown ||
        isFile
    ),
    'data-filled-within': dataAttr(
      isFilledWithin ||
        hasPlaceholder ||
        hasStartContent ||
        isPlaceholderShown ||
        isFile
    ),
    'data-focus-within': dataAttr(isFocusWithin),
    'data-focus-visible': dataAttr(showFocusRing),
    'data-readonly': dataAttr(isReadOnly),
    'data-focus': dataAttr(isFocused),
    'data-hover': dataAttr(isHoveredAny),
    'data-required': dataAttr(props.isRequired),
    'data-invalid': dataAttr(isInvalid),
    'data-disabled': dataAttr(isDisabled),
    'data-has-elements': dataAttr(hasLabel || !!description || !!errorText),
    'data-has-helper': dataAttr(hasHelper),
    'data-has-label': dataAttr(hasLabel),
    'data-has-value': dataAttr(!isPlaceholderShown),
    ...focusWithinProps,
    onPointerDown: endAutoFocusRing
  }

  // 原样落到 DOM 的属性排在 react-aria 的之后: 原生 readOnly 盖过 isReadOnly 给的 false (v2 同序)
  const nativeProps = {
    min: props.min,
    max: props.max,
    accept: props.accept,
    readOnly: props.readOnly
  }

  const fieldElementProps = {
    'data-slot': 'input',
    'data-filled': dataAttr(isFilled),
    'data-filled-within': dataAttr(isFilledWithin),
    'data-has-start-content': dataAttr(hasStartContent),
    'data-has-end-content': dataAttr(!!endContent),
    'data-type': type,
    ...mergeProps(focusProps, fieldProps, nativeProps, {
      onBlur: endAutoFocusRing
    }),
    className: slots.input,
    'aria-readonly': isReadOnly || undefined,
    onChange: chain(fieldProps.onChange, onChange),
    onKeyDown: chain(fieldProps.onKeyDown, handleKeyDown),
    ref
  }

  const inputWrapperProps = {
    'data-slot': 'input-wrapper',
    'data-hover': dataAttr(isHoveredAny),
    'data-focus-visible': dataAttr(showFocusRing),
    'data-focus': dataAttr(isFocused),
    className: cn(
      slots.inputWrapper,
      isMultiline && hasLabel && multilineLabelWrapper,
      props.classNames?.inputWrapper
    ),
    ...hoverProps,
    onClick: focusField,
    style: { cursor: 'text' }
  }

  const innerWrapperProps = {
    'data-slot': 'inner-wrapper',
    className: slots.innerWrapper,
    onClick: focusField
  }

  const labelElement = hasLabel ? (
    <label
      data-slot="label"
      className={slots.label}
      {...mergeProps(labelProps, labelHoverProps)}
    >
      {label}
    </label>
  ) : null

  const showError = isInvalid && !!errorText
  const helperElement =
    hasHelper && (showError || description) ? (
      <div data-slot="helper-wrapper" className={slots.helperWrapper}>
        {showError ? (
          <div
            {...errorMessageProps}
            data-slot="error-message"
            className={slots.errorMessage}
          >
            {errorText}
          </div>
        ) : (
          <div
            {...descriptionProps}
            data-slot="description"
            className={slots.description}
          >
            {description}
          </div>
        )}
      </div>
    ) : null

  return {
    slots,
    value,
    domRef,
    isDisabled,
    isClearable,
    clear,
    baseProps,
    fieldElementProps,
    inputWrapperProps,
    innerWrapperProps,
    labelElement,
    helperElement
  }
}
