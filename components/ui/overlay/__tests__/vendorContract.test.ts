import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

// 定位浮层 (../PositionedOverlay.tsx) 靠着 react-aria-components 与 react-aria 的几处内部行为才成立,
// 它们变了不会报错, 只会让「点外面」「弹窗里打开」静默失效。这里读两个包的产物源码把它们钉住。
// 两个包在 package.json 里钉的是精确版本, 只有升级时这里才会变红: 那时逐条对照新版本的源码, 行为
// 仍成立就改正则并把版本加进表里, 不成立就先改浮层 (并在浏览器里重跑点外面 / 弹窗里的冒烟)
const REVIEWED = {
  'react-aria-components': ['1.23.0'],
  'react-aria': ['3.54.0']
}

const root = process.cwd()
const read = (file: string) =>
  readFileSync(join(root, 'node_modules', file), 'utf8')
const popoverRac = read('react-aria-components/dist/private/Popover.mjs')
const usePopover = read('react-aria/dist/private/overlays/usePopover.mjs')
const useOverlay = read('react-aria/dist/private/overlays/useOverlay.mjs')
const useInteractOutside = read(
  'react-aria/dist/private/interactions/useInteractOutside.mjs'
)

// 产物里的变量名带随包变化的哈希, 正则只认去掉哈希后的部分
const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const importAlias = (source: string, name: string) => {
  const match = new RegExp(`\\b${name} as (\\$[\\w$]+)`).exec(source)
  expect(match, `${name} 不再从同一处导入`).not.toBeNull()
  return escapeRegExp(match![1])
}

describe('定位浮层依赖的 react-aria 内部行为', () => {
  it('装着的版本是逐条核对过的版本', () => {
    for (const [name, versions] of Object.entries(REVIEWED)) {
      const { version } = JSON.parse(read(`${name}/package.json`)) as {
        version: string
      }
      expect(versions, `${name}@${version} 还没对照下面几条核对过`).toContain(
        version
      )
    }
  })

  it('RAC 的 Popover 把浮层元素包在一层不生成盒子的容器里, 并以它为浮层组', () => {
    // popoverRef.current.parentElement 就是这层: 点外面判断「里面」、子菜单放进来都靠它。
    // display 的取值写成拼接: Tailwind 会扫测试文件, 它同名的工具类字面量会让站点 CSS 多出一条规则
    const display = ['con', 'tents'].join('')
    expect(popoverRac).toMatch(
      new RegExp(
        `ref: containerRef,\\s*style: \\{\\s*display: '${display}'\\s*\\}`
      )
    )
    expect(popoverRac).toContain(
      'groupRef: isSubPopover ? groupCtx : containerRef'
    )
    // 子菜单不带 trigger='SubmenuTrigger', 走根浮层这一支: 传送门取我们给的容器
    expect(popoverRac).toMatch(/portalContainer: UNSTABLE_portalContainer\s*\}/)
  })

  it('RAC 的 Popover 不传 isOpen 时用 OverlayTriggerStateContext 里的开关状态', () => {
    expect(popoverRac).toMatch(
      /props\.isOpen != null \|\| props\.defaultOpen != null \|\| !contextState \? localState : contextState/
    )
    // 进出场的 CSS 挂在这两个属性上, 退场等这个元素自己的动画跑完才卸载
    expect(popoverRac).toContain('"data-entering": isEntering || undefined')
    expect(popoverRac).toContain('"data-exiting": isExiting || undefined')
    // 量好的锚点宽度写在浮层元素上, base 继承它 (选择框、自动完成经 classNames.base 取作宽度)
    expect(popoverRac).toContain(
      "'--trigger-width': renderProps.style?.['--trigger-width'] || triggerWidth"
    )
  })

  it('非模态的 usePopover 不自己处理点外面, 并把浮层组登记为可见 (不被已打开的模态弹窗 inert)', () => {
    // 处理点外面的话, 它在自己是最上层时 stopPropagation, 点击就穿不过去了
    expect(usePopover).toContain('isDismissable: !isNonModal || isSubmenu')
    const keepVisible = importAlias(usePopover, 'keepVisible')
    expect(usePopover).toMatch(
      new RegExp(
        `if \\(isNonModal\\) return \\(0, ${keepVisible}\\)\\(groupRef\\?\\.current \\?\\? popoverRef\\.current\\)`
      )
    )
  })

  it('useOverlay 不论能否点外面关都入栈, 模态弹窗只在按下时自己是最上层才在点击时关', () => {
    // 弹窗里开着气泡时, 点外面第一下只关气泡靠这两条
    expect(useOverlay).toMatch(
      /if \(isOpen && !\$\w+\$var\$visibleOverlays\.includes\(ref\)\) \{\s*\$\w+\$var\$visibleOverlays\.push\(ref\)/
    )
    expect(useOverlay).toContain('lastVisibleOverlay.current = topMostOverlay')
    expect(useOverlay).toContain(
      'if (lastVisibleOverlay.current === ref) onHide()'
    )
  })

  it('useInteractOutside 在 pointerdown 时报开始, 在 click 时报结束', () => {
    // 鼠标在按下时关 (开始), 触摸在点按的 click 上关 (结束)
    expect(useInteractOutside).toContain(
      "addEventListener('pointerdown', onPointerDown, true)"
    )
    expect(useInteractOutside).toContain(
      "addEventListener('click', onClick, true)"
    )
    // 开始只在也给了 onInteractOutside 时报 (浮层两个都传)
    expect(useInteractOutside).toContain(
      'if (onInteractOutsideStart) onInteractOutsideStart(e)'
    )
  })
})
