import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

// 定位浮层 (../PositionedOverlay.tsx) 靠着 react-aria-components 与 react-aria 的几处内部行为才成立,
// 它们变了不会报错, 只会让「点外面关、点击穿过去」「在已打开的弹窗里打开」等静默变样。没有 DOM 测试层,
// 这里读两个包的产物源码与导出把它们钉住 (与 capVendorContract.test.ts 同法)。两个包钉的是精确版本,
// 只有升级时这里才会变红: 那时逐条对照新版本的源码, 行为仍成立就改正则与版本号, 不成立就先改浮层
// (并在浏览器里重跑点外面 / 弹窗里的冒烟)。每条注释里的 :行号 指 PositionedOverlay.tsx 里依赖它的那一行。
// 产物里的变量名带随包变化的哈希: 正则只认去掉哈希后的部分, 跨行处一律写 \s*
const PINNED = {
  'react-aria-components': '1.23.0',
  'react-aria': '3.54.0'
}

const root = process.cwd()
const read = (file: string) =>
  readFileSync(join(root, 'node_modules', file), 'utf8')
const readManifest = (file: string) =>
  JSON.parse(readFileSync(file, 'utf8')) as {
    version: string
    dependencies: Record<string, string>
    exports: Record<string, { import: string }>
  }

const racExports = read('react-aria-components/dist/exports/index.mjs')
const racPopover = read('react-aria-components/dist/private/Popover.mjs')
const ariaExports = read('react-aria/dist/exports/index.mjs')
const usePopover = read('react-aria/dist/private/overlays/usePopover.mjs')
const useOverlay = read('react-aria/dist/private/overlays/useOverlay.mjs')
const useOverlayPosition = read(
  'react-aria/dist/private/overlays/useOverlayPosition.mjs'
)
const overlay = read('react-aria/dist/private/overlays/Overlay.mjs')
const useDialog = read('react-aria/dist/private/dialog/useDialog.mjs')
const useInteractOutside = read(
  'react-aria/dist/private/interactions/useInteractOutside.mjs'
)

const useMenuItem = read('react-aria/dist/private/menu/useMenuItem.mjs')
const openLink = read('react-aria/dist/private/utils/openLink.mjs')

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// 模块内对导入名的引用写成带哈希的别名, 从 import 语句里取出来再拼进正则
const importAlias = (source: string, name: string) => {
  const match = new RegExp(`\\b${name} as (\\$[\\w$]+)`).exec(source)
  expect(match, `${name} 不再这样导入`).not.toBeNull()
  return escapeRegExp(match![1])
}

describe('定位浮层依赖的 react-aria-components 1.23 / react-aria 3.54 内部行为', () => {
  it('package.json 钉的与装着的都是核对过的精确版本', () => {
    const manifest = readManifest(join(root, 'package.json'))
    for (const [name, version] of Object.entries(PINNED)) {
      // 一升级就红: 先逐条对照下面几条, 再改这里的版本号
      expect(manifest.dependencies[name]).toBe(version)
      expect(
        readManifest(join(root, 'node_modules', name, 'package.json')).version
      ).toBe(version)
    }
  })

  it('下面读的文件就是两边的导入解析到的那一份', () => {
    // 依赖它: :10-18 的导入与 RAC 内部的导入落在同一组模块上 (react-aria 的浮层栈是模块级变量, 两边共用)
    const racManifest = readManifest(
      join(root, 'node_modules/react-aria-components/package.json')
    )
    const ariaManifest = readManifest(
      join(root, 'node_modules/react-aria/package.json')
    )
    expect(racManifest.exports['.'].import).toBe('./dist/exports/index.mjs')
    expect(racExports).toMatch(
      /import \{Popover as [^}]*\} from "\.\.\/private\/Popover\.mjs"/
    )
    expect(racPopover).toMatch(
      /import \{usePopover as [\w$]+\} from "react-aria\/usePopover"/
    )
    expect(racPopover).toMatch(
      /\bOverlay as [\w$]+\} from "react-aria\/Overlay"/
    )
    expect(ariaManifest.exports['.'].import).toBe('./dist/exports/index.mjs')
    expect(ariaManifest.exports['./*'].import).toBe('./dist/exports/*.mjs')
    expect(read('react-aria/dist/exports/usePopover.mjs')).toContain(
      'from "../private/overlays/usePopover.mjs"'
    )
    expect(read('react-aria/dist/exports/Overlay.mjs')).toContain(
      'from "../private/overlays/Overlay.mjs"'
    )
    expect(ariaExports).toMatch(
      /\{useInteractOutside as [\w$]+\} from "\.\.\/private\/interactions\/useInteractOutside\.mjs"/
    )
    expect(ariaExports).toMatch(
      /\{useDialog as [\w$]+\} from "\.\.\/private\/dialog\/useDialog\.mjs"/
    )
  })

  it('Popover 把定位的元素包在一层 display: contents 的容器里, 并以它为浮层组', () => {
    // display 的取值拼出来写: Tailwind 会扫测试文件, 同名工具类的字面量会让站点 CSS 多一条规则
    const display = ['con', 'tents'].join('')
    // 依赖它: :150 groupRef 的 `popoverRef.current?.parentElement ?? null` 取到的就是这层容器
    expect(racPopover).toMatch(
      new RegExp(
        `ref: containerRef,\\s*style: \\{\\s*display: '${display}'\\s*\\}`
      )
    )
    // 依赖它: :176 useInteractOutside({ ref: groupRef }) 与 react-aria 入栈、keepVisible 用的是同一个元素
    expect(racPopover).toContain(
      'groupRef: isSubPopover ? groupCtx : containerRef'
    )
  })

  it('usePopover 的非模态路径: 不自己处理点外面, 对浮层组调 keepVisible, 页面滚动即关, 不锁滚动', () => {
    // 依赖它: :196 isNonModal —— 点外面只经 :175 的 useInteractOutside, 不被 stopPropagation, 点击能穿过去
    expect(usePopover).toContain('isDismissable: !isNonModal || isSubmenu')
    // 依赖它: :196 isNonModal —— 在已打开的模态弹窗里打开时不被 inert (keepVisible 的别名取自 import)
    const keepVisible = importAlias(usePopover, 'keepVisible')
    expect(usePopover).toMatch(
      new RegExp(
        `if \\(isNonModal\\) return \\(0, ${keepVisible}\\)\\(groupRef\\?\\.current \\?\\? popoverRef\\.current\\)`
      )
    )
    // 依赖它: :30 注释里的「页面滚动即关」—— 非模态才把 close 交给定位, 定位再交给 useCloseOnScroll
    expect(usePopover).toContain(
      'onClose: isNonModal && !isSubmenu ? state.close : null'
    )
    const closeOnScroll = importAlias(useOverlayPosition, 'useCloseOnScroll')
    expect(useOverlayPosition).toMatch(
      new RegExp(
        `\\(0, ${closeOnScroll}\\)\\(\\{\\s*triggerRef: targetRef,\\s*isOpen: isOpen,\\s*onClose: onClose && close\\s*\\}\\)`
      )
    )
    // 依赖它: :130 只有 shouldBlockScroll 才锁滚动 —— 非模态的 usePopover 自己不上锁
    expect(usePopover).toMatch(
      /\(\{\s*isDisabled: isNonModal \|\| !state\.isOpen\s*\}\)/
    )
  })

  it('Popover 收 UNSTABLE_portalContainer、triggerRef、scrollRef、isNonModal、shouldCloseOnInteractOutside 并交给对应的 hook', () => {
    // 依赖它: :199 UNSTABLE_portalContainer —— 子菜单放进外层浮层的组 (不带 SubmenuTrigger, 走根浮层这一支)
    expect(racPopover).toContain(
      'UNSTABLE_portalContainer: UNSTABLE_portalContainer'
    )
    expect(racPopover).toMatch(/portalContainer: UNSTABLE_portalContainer\s*\}/)
    // 依赖它: :197 triggerRef —— 定位的锚点, 也是 --trigger-width 量的元素
    expect(racPopover).toContain('triggerRef: props.triggerRef')
    expect(usePopover).toMatch(
      /targetRef: triggerRef,\s*overlayRef: popoverRef/
    )
    // 依赖它: :198 scrollRef —— Popover 把其余属性原样交给 usePopover, 它再交给 useOverlayPosition
    expect(racPopover).toMatch(/usePopover\)\(\{\s*\.\.\.props,/)
    expect(usePopover).toMatch(
      /\(\{\s*\.\.\.otherProps,\s*targetRef: triggerRef/
    )
    expect(useOverlayPosition).toContain('scrollRef: scrollRef = overlayRef')
    // 依赖它: :196 isNonModal 经 usePopover 的解构取到 (上一条的几处判断读的就是它)
    expect(usePopover).toMatch(
      /let \{ triggerRef: triggerRef, popoverRef: popoverRef, groupRef: groupRef, isNonModal: isNonModal,/
    )
    // 依赖它: :207 shouldCloseOnInteractOutside —— 失焦关闭用同一个判据 (点外面那一半归 :175)
    expect(usePopover).toMatch(
      /shouldCloseOnInteractOutside: shouldCloseOnInteractOutside\s*\}, groupRef \?\? popoverRef\)/
    )
    expect(useOverlay).toContain(
      'if (!shouldCloseOnInteractOutside || shouldCloseOnInteractOutside(e.relatedTarget)) onClose?.()'
    )
  })

  it('isNonModal 时定位的元素不带 role=dialog、没有遮罩, 只留末尾的「取消」按钮', () => {
    // 依赖它: :196 isNonModal —— 对话框的 role 只由 :290 / :259 那一层写, 不出现两层 dialog
    expect(racPopover).toMatch(
      /let shouldBeDialog = [^;]*!props\.isNonModal \|\| props\.trigger === 'SubmenuTrigger'/
    )
    expect(racPopover).toContain("role: isDialog ? 'dialog' : undefined")
    // 依赖它: :196 isNonModal —— 没有盖住页面的遮罩, 外面的点击落到页面上
    expect(racPopover).toMatch(
      /!props\.isNonModal && state\.isOpen && [^;]*?"data-testid": "underlay"/
    )
    // 依赖它: :30 注释里「末尾的取消按钮」—— 两个 DismissButton 里只有前面那个以 !isNonModal 为条件
    // (正则只钉这两个记号, 不钉它们在 createElement 参数里的位置)
    expect(
      racPopover.match(/createElement\(\(0, \$[\w$]*DismissButton\)/g)
    ).toHaveLength(2)
    expect(racPopover).toMatch(
      /!props\.isNonModal && [^;]*?createElement\(\(0, \$[\w$]*DismissButton\)/
    )
  })

  it('导出的 OverlayTriggerStateContext 就是 Popover 读开关状态的那一个', () => {
    // 依赖它: :192 `<OverlayTriggerStateContext.Provider value={state}>` 包着不传 isOpen 的 <Popover>
    const context = importAlias(racPopover, 'OverlayTriggerStateContext')
    expect(racExports).toMatch(
      new RegExp(
        `OverlayTriggerStateContext as ${context}\\} from "\\.\\./private/Dialog\\.mjs"`
      )
    )
    expect(racPopover).toMatch(
      new RegExp(
        `let contextState = \\(0, \\$[\\w$]+useContext\\)\\(\\(0, ${context}\\)\\)`
      )
    )
    expect(racPopover).toMatch(
      /props\.isOpen != null \|\| props\.defaultOpen != null \|\| !contextState \? localState : contextState/
    )
  })

  it('Popover 在定位的元素上写 --trigger-width 与进出场的 data 属性', () => {
    // 依赖它: :209-196 —— style 不写这个变量, RAC 量好的锚点宽度留在元素上, 族在 classNames.base 里取它作宽度
    expect(racPopover).toContain(
      "'--trigger-width': renderProps.style?.['--trigger-width'] || triggerWidth"
    )
    // 依赖它: :195 data-kun-overlay 元素上的进出场 CSS (styles/overlay-surface.css); 退场等这个元素自己的动画放完才卸载
    expect(racPopover).toContain('"data-entering": isEntering || undefined')
    expect(racPopover).toContain('"data-exiting": isExiting || undefined')
  })

  it('useInteractOutside: 给了 onInteractOutside 才报开始, 按下报开始、click 报结束, 按在 top-layer 里不算', () => {
    // 依赖它: :178 与 :184 两个回调都传 —— 只传 onInteractOutsideStart 时开始 (鼠标按下就关) 不会报
    expect(useInteractOutside).toMatch(
      /if \(onInteractOutside && \$[\w$]+\$var\$isValidEvent\(e, ref\)\) \{\s*if \(onInteractOutsideStart\) onInteractOutsideStart\(e\)/
    )
    // 依赖它: :180 / :185 —— 鼠标 / 笔在 pointerdown (开始) 时关, 触摸在点按的 click (结束) 上关
    expect(useInteractOutside).toContain(
      "addEventListener('pointerdown', onPointerDown, true)"
    )
    expect(useInteractOutside).toContain(
      "addEventListener('click', onClick, true)"
    )
    // 依赖它: :175 —— 按在 toast 等登记了 top-layer 的元素上不关浮层
    expect(useInteractOutside).toContain(
      "if (target.closest('[data-react-aria-top-layer]')) return false"
    )
  })

  it('useOverlay 不论能否点外面关都入栈, 模态弹窗只在按下时自己是最上层才在点击时关', () => {
    // 依赖它: :173-159 —— isNonModal 的浮层仍经 usePopover 的 useOverlay 入栈, 弹窗里开着气泡时外面第一下只关气泡
    expect(useOverlay).toMatch(
      /if \(isOpen && !\$[\w$]+\$var\$visibleOverlays\.includes\(ref\)\) \{\s*\$[\w$]+\$var\$visibleOverlays\.push\(ref\)/
    )
    expect(useOverlay).toContain('lastVisibleOverlay.current = topMostOverlay')
    expect(useOverlay).toContain(
      'if (lastVisibleOverlay.current === ref) onHide()'
    )
  })

  it('焦点约束只经 useDialog 打开, Popover 外层的 FocusScope 默认归还焦点', () => {
    // 依赖它: :259 ContainedDialog 调 useDialog 来约束焦点 (缩进不钉, 只钉这次调用本身)
    const focusContain = importAlias(useDialog, 'useOverlayFocusContain')
    expect(useDialog).toMatch(new RegExp(`\\(0, ${focusContain}\\)\\(\\);`))
    expect(overlay).toContain('setContain?.(true)')
    expect(overlay).toContain(
      'contain: (props.shouldContainFocus || contain) && !isExiting'
    )
    // 依赖它: :277-263 LooseDialog 不调 useDialog 就不约束 —— isNonModal 时 Popover 自己不要求约束
    expect(racPopover).toContain(
      "shouldContainFocus: isDialog && props.trigger !== 'PreviewTrigger'"
    )
    // 依赖它: :277-263 Tab 出去时由这层 FocusScope 把焦点交给锚点前后的元素, 随即失焦关闭
    expect(overlay).toContain('restoreFocus: props.restoreFocus ?? true')
  })
})

// 带 href 的下拉项 (../../Dropdown.tsx 的 KunDropdownItemProps.href / target / rel) 是外链时靠这几处:
// 页头的「购买」菜单 (components/patch/header/button/BuyButton.tsx) 把去向写成 href + target, 自己
// 不接点击。它们变了菜单项仍然渲染得出来, 只是链接悄悄换了去向 (新标签的在本页打开, 或外站地址被交给
// router.push), 所以与上面同法钉住
describe('下拉菜单项的链接属性依赖的 react-aria 3.54 内部行为', () => {
  it('useMenuItem 从集合项的 props 取链接属性并写到菜单项的元素上', () => {
    const useLinkProps = importAlias(useMenuItem, 'useLinkProps')
    const mergeProps = importAlias(useMenuItem, 'mergeProps')
    // 依赖它: Dropdown.tsx 的 MenuItem 不自己写 href / target / rel, 只展开 menuItemProps
    expect(useMenuItem).toMatch(
      new RegExp(
        `let linkProps = \\(0, ${useLinkProps}\\)\\(item\\?\\.props\\);`
      )
    )
    expect(useMenuItem).toMatch(
      new RegExp(`\\.\\.\\.\\(0, ${mergeProps}\\)\\(domProps, linkProps, `)
    )
  })

  it('useLinkProps 原样透传 target 与 rel (只有 href 经 router 的 useHref)', () => {
    expect(openLink).toMatch(
      /for \(let key of \[\s*'href',\s*'target',\s*'rel',\s*'download',\s*'ping',\s*'referrerPolicy'\s*\]\)if \(key in props && props\[key\] !== undefined\) linkProps\[key\] = key === 'href' \? href : props\[key\];/
    )
  })

  it('点击只在同源且没有 target 时交给客户端路由, 其余留给浏览器', () => {
    const handleLinkClick = importAlias(useMenuItem, 'handleLinkClick')
    // 依赖它: 菜单项被点到 (鼠标、Enter、Space 都落到 click) 时在这里决定去向
    expect(useMenuItem).toMatch(
      new RegExp(
        `\\(0, ${handleLinkClick}\\)\\(e, router, item\\.props\\.href, item\\?\\.props\\.routerOptions\\);`
      )
    )
    // 依赖它: 带 target="_blank" 的项与外站地址不走 router.push (RootMenu 的 RouterProvider), 由浏览器
    // 按 <a> 的默认行为打开; 站内的 /redirect?url=… 没有 target、同源, 才走客户端跳转
    expect(openLink).toContain(
      "return (!target || target === '_self') && link.origin === location.origin && !link.hasAttribute('download')"
    )
    expect(openLink).toMatch(
      /if \(!router\.isNative && e\.currentTarget instanceof HTMLAnchorElement && e\.currentTarget\.href && [^\n]*\n\s*!e\.isDefaultPrevented\(\) && \$[\w$]+\(e\.currentTarget, e\) && href\) \{\s*e\.preventDefault\(\);\s*router\.open\(e\.currentTarget, e, href, routerOptions\);/
    )
    // 依赖它: Enter 落在 <a> 上时不代它 click, 交给浏览器的原生激活 (随后同样进上面的 onClick)
    expect(useMenuItem).toContain("if (target.tagName !== 'A') {")
  })
})
