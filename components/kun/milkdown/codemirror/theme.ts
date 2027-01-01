import { EditorView } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'
import type { Extension } from '@codemirror/state'

// Enhanced color palette with NextUI tokens
const colors = {
  primary: 'hsl(var(--heroui-primary-500))',
  primaryLight: 'hsl(var(--heroui-primary-400))',
  primaryDark: 'hsl(var(--heroui-primary-600))',
  secondary: 'hsl(var(--heroui-secondary-500))',
  secondaryLight: 'hsl(var(--heroui-secondary-400))',
  success: 'hsl(var(--heroui-success-500))',
  successLight: 'hsl(var(--heroui-success-400))',
  warning: 'hsl(var(--heroui-warning-500))',
  warningLight: 'hsl(var(--heroui-warning-400))',
  danger: 'hsl(var(--heroui-danger-500))',
  dangerLight: 'hsl(var(--heroui-danger-400))',
  foreground: 'hsl(var(--heroui-foreground-500))',
  background: 'hsl(var(--heroui-background-100))',
  backgroundAlpha: 'hsl(var(--heroui-background-100) / 0.7)',
  overlay: 'hsl(var(--heroui-overlay-200))',
  overlayLight: 'hsl(var(--heroui-overlay-100))',
  border: 'hsl(var(--heroui-default-200))',
  focusRing: 'hsl(var(--heroui-primary-200))',
  divider: 'hsl(var(--heroui-divider))',
  content1: 'hsl(var(--heroui-content1))',
  content2: 'hsl(var(--heroui-content2))',
  content3: 'hsl(var(--heroui-content3))',
  content4: 'hsl(var(--heroui-content4))'
}

export const kunCMTheme = () => {
  return EditorView.theme({
    '&': {
      backgroundColor: colors.backgroundAlpha,
      border: `1px solid ${colors.border}`,
      borderRadius: '0.5rem',
      lineHeight: '1.5',
      scrollbarWidth: 'none',
      minHeight: '300px',
      transition: 'border-color 150ms, box-shadow 150ms'
    },

    '&.cm-focused': {
      outline: 'none',
      borderColor: colors.primary,
      boxShadow: `0 0 0 2px ${colors.focusRing}`
    },

    '.cm-scroller': {
      display: 'block !important',
      // 与站内 code / font-mono 同一个等宽字体栈, 盖掉基础主题只写的 monospace
      fontFamily: 'var(--font-mono)',
      lineHeight: '1.5',
      minHeight: '300px',
      padding: '0',
      cursor: 'text',
      maxWidth: '100%',
      scrollbarWidth: 'none',
      overflow: 'visible !important',
      '&>.div': {
        maxWidth: '100%'
      }
    },

    // 让整个最小高度区域都落在 .cm-content (contenteditable) 内, 内容为空时点击任意空白处
    // 都能直接命中 CodeMirror 的 mousedown 并聚焦开始输入
    '.cm-content': {
      minHeight: '300px',
      padding: '1rem',
      cursor: 'text'
    },

    '.cm-line': {
      padding: '0',
      borderRadius: '0.375rem',
      maxWidth: '100%',
      whiteSpace: 'pre-wrap',
      // 没有断点的长串 (图片地址里的哈希) 也在行内折行: 编辑器不横向滚动, 宿主卡片也不能
      // 再是滚动容器 (搜索面板与工具栏要吸住视口), 溢出的部分会被卡片裁掉、够不着
      overflowWrap: 'anywhere',
      '&:hover': {
        backgroundColor: colors.overlayLight
      }
    },

    '&.cm-focused .cm-cursor': {
      borderLeftColor: colors.primary,
      borderLeftWidth: '2px'
    },

    '.cm-panels': {
      // 面板吸在视口底边时盖在正文上面, 要不透明 (--heroui-background-100 没有定义,
      // colors.background 算出来是透明的)。取宿主卡片的底色, 留在原位时看上去不变
      backgroundColor: colors.content1,
      color: colors.foreground,
      cursor: 'default',
      borderRadius: '0.5rem',
      margin: '0.5rem'
    },
    '.cm-panels.cm-panels-top': {
      borderBottom: `1px solid ${colors.divider}`
    },
    '.cm-panels.cm-panels-bottom': {
      borderTop: `1px solid ${colors.divider}`
    },

    '.cm-searchMatch': {
      backgroundColor: `${colors.primaryLight}50`,
      outline: `1px solid ${colors.primaryLight}`,
      borderRadius: '2px'
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: `${colors.primary}40`
    },

    '.cm-activeLine': {
      backgroundColor: `${colors.content1}30`,
      borderRadius: '0.375rem'
    },
    '.cm-selectionMatch': {
      backgroundColor: `${colors.primary}20`,
      borderRadius: '2px'
    },

    '.cm-matchingBracket, .cm-nonmatchingBracket': {
      backgroundColor: `${colors.warning}30`,
      outline: 'none',
      borderRadius: '2px',
      padding: '0 1px',
      fontWeight: '600'
    },

    '.cm-gutters': {
      backgroundColor: 'transparent',
      border: 'none',
      borderRadius: '0.5rem',
      fontFamily: 'var(--font-mono)',
      fontSize: '0.85em',
      padding: '0 0.5rem'
    },

    '.cm-lineNumbers': {
      color: colors.content3
    },

    '.cm-foldGutter': {
      color: colors.content3
    },

    '.cm-tooltip': {
      backgroundColor: colors.background,
      border: `1px solid ${colors.divider}`,
      borderRadius: '0.5rem',
      boxShadow:
        '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
      overflow: 'hidden'
    },

    '.cm-tooltip-autocomplete': {
      '& > ul': {
        fontFamily: 'var(--font-mono)',
        fontSize: '0.9rem',
        maxHeight: '20rem'
      },
      '& > ul > li': {
        padding: '0.375rem 0.75rem',
        borderRadius: '0.25rem'
      },
      '& > ul > li[aria-selected]': {
        backgroundColor: colors.content1,
        color: colors.foreground
      }
    },

    '&::-webkit-scrollbar': {
      width: '6px',
      height: '6px'
    },
    '&::-webkit-scrollbar-track': {
      background: 'transparent'
    },
    '&::-webkit-scrollbar-thumb': {
      backgroundColor: colors.content3,
      borderRadius: '3px',
      '&:hover': {
        backgroundColor: colors.content2
      }
    }
  })
}

export const kunCMHighlightStyle = () =>
  HighlightStyle.define([
    // Keywords and control flow
    { tag: t.keyword, color: colors.primary, fontWeight: '600' },
    { tag: t.controlKeyword, color: colors.primary, fontWeight: '600' },
    { tag: t.moduleKeyword, color: colors.primary, fontWeight: '600' },

    // Variables and properties
    { tag: [t.propertyName, t.macroName], color: colors.secondary },
    { tag: t.variableName, color: colors.foreground },
    {
      tag: t.definition(t.variableName),
      color: colors.secondary,
      fontWeight: '600'
    },

    // Functions
    {
      tag: [t.function(t.variableName), t.labelName],
      color: colors.success,
      fontWeight: '500'
    },
    {
      tag: t.definition(t.function(t.variableName)),
      color: colors.success,
      fontWeight: '600'
    },

    // Types and classes
    {
      tag: [t.typeName, t.className, t.namespace],
      color: colors.warning,
      fontWeight: '500'
    },
    { tag: [t.annotation, t.modifier], color: colors.warningLight },

    // Constants and literals
    {
      tag: [t.number, t.bool, t.null],
      color: colors.secondary,
      fontWeight: '500'
    },
    { tag: t.string, color: colors.success },
    { tag: t.regexp, color: colors.warning },

    // Special syntax
    { tag: [t.meta, t.comment], color: colors.foreground, fontStyle: 'italic' },
    { tag: t.tagName, color: colors.primary, fontWeight: '500' },
    { tag: t.attributeName, color: colors.warning },

    // Markdown specific
    { tag: t.heading, color: colors.primary, fontWeight: '700' },
    {
      tag: [t.url, t.link],
      color: colors.success,
      textDecoration: 'underline'
    },
    { tag: t.emphasis, fontStyle: 'italic' },
    { tag: t.strong, fontWeight: '700' },

    // Special cases
    {
      tag: t.invalid,
      color: colors.danger,
      borderBottom: `2px dotted ${colors.danger}`
    },
    { tag: t.changed, color: colors.warning },
    { tag: t.inserted, color: colors.success },
    { tag: t.deleted, color: colors.danger }
  ])

export const kunCM = (): Extension => [
  kunCMTheme(),
  syntaxHighlighting(kunCMHighlightStyle())
]
