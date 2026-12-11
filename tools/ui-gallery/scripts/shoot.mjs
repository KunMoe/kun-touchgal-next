// 对照页截图: 逐格截 PNG 与计算样式 JSON, 供 compare.mjs 比对两次截图 (v2 与 v3, 或 v2 与 v2 复拍)。
//
//   node tools/ui-gallery/scripts/shoot.mjs --base http://127.0.0.1:3331 --label v2 \
//     [--theme light|dark|both] [--viewport 1280x900,390x844] [--only /chip,/modal] [--jobs 2] [--out <dir>]
//
// 输出: <out>/<label>/<theme>-<WxH>/<family>/<group>/<id>.<state>.png|json 与 <out>/<label>/manifest.json。
// <out> 缺省是工作树旁边的 gallery-out (docs/tmp/heroui-v3/gallery-out)。
// 截图对象是 `next build` + `next start` 起的对照页 (没有 HMR); 浏览器是本机 Chrome 的无头模式 (cdp.mjs)。
//
// 可复现性靠这几件事 (两次截图要逐像素相同):
// - 无限循环的动画 (Spinner、Skeleton 的闪光) 暂停在第 0 帧, 有限的动画与 CSS 过渡直接跳到终点,
//   再逐帧采样格子与弹层的几何与不透明度, 连续 3 帧不变才截 (framer-motion 的 JS 动画靠这一步等完)
// - 隐藏光标插入符; 设备像素比 1; 固定颜色空间; 隐藏滚动条 (见 cdp.mjs 的启动参数)
// - 每格每个状态之前复位: 鼠标移到左上角 (页边距, 不在任何格子上)、失焦、清掉文本选区
// - 按下态在目标上按下 (带压力, 见 mouse)、截图、再拖到格子外松开: 不触发 onPress / 点击 (链接不跳转,
//   按钮没有涟漪); 链接设为不可拖拽, 拖出去时不会开始拖放。按下排在每格的最后 (之后只有点击态, 见 cellStateOrder)
// - 点击态 (只给写了 click 的格子, 复制按钮的「已复制」) 真的在目标上点一下: 只在这一下放行点击;
//   剪贴板写入换成直接成功的空函数 (结果固定, 也不碰本机剪贴板)。排在按下之后, 是每格最后一个状态
// - 焦点态先把焦点放在格子的说明文字上 (tabIndex=-1), 再按 Tab: 焦点以键盘方式进入格子 (focus-visible);
//   格子写了 data-keys 就接着依次按这几个键 (表格里用方向键、End 把焦点移到行头、按钮、勾选框)
// - 打开态同样从说明文字 Tab 进格子, 再按 data-open-keys (缺省 ArrowDown) 打开弹层;
//   弹层悬停态像点击态那样用鼠标打开, 等弹层停稳后把鼠标移到 data-overlay-target 选中的弹层元素上。
//   这两个态截完都按 Escape, 等弹层收起
// - 写了 data-remeasure 的格子, 交互之后等弹层停稳、再让 react-aria 重新量一次弹层位置 (见 remeasure)
// - 每格单独成一个合成层 (见 preparePage): 两次截图里格子上方的格子高度不同时 (v2 与 v3), 同一格的像素
//   不随它在页面上的位置变
import fs from 'node:fs'
import path from 'node:path'
import { launch, sleep } from './cdp.mjs'
import { DEFAULT_OUT } from './out.mjs'

const log = (line) => process.stdout.write(`${line}\n`)

const parseArgs = (argv) => {
  const args = {
    base: null,
    label: null,
    theme: 'both',
    viewport: '1280x900,390x844',
    only: null,
    jobs: 2,
    out: DEFAULT_OUT
  }
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '')
    if (!(key in args)) {
      throw new Error(`未知参数: ${argv[i]}`)
    }
    args[key] = argv[++i]
  }
  if (!args.base || !args.label) {
    throw new Error('必须给出 --base 与 --label')
  }
  if (!/^[\w.-]+$/.test(args.label)) {
    throw new Error(`--label 只能含字母、数字、点、横线与下划线: ${args.label}`)
  }
  const themes = args.theme === 'both' ? ['light', 'dark'] : [args.theme]
  for (const theme of themes) {
    if (theme !== 'light' && theme !== 'dark') {
      throw new Error(`--theme 只能是 light / dark / both: ${args.theme}`)
    }
  }
  const viewports = args.viewport.split(',').map((text) => {
    const match = /^(\d+)x(\d+)$/.exec(text.trim())
    if (!match) {
      throw new Error(`--viewport 的格式是 宽x高: ${text}`)
    }
    return { width: Number(match[1]), height: Number(match[2]) }
  })
  return {
    base: args.base.replace(/\/$/, ''),
    label: args.label,
    themes,
    viewports,
    only: args.only ? args.only.split(',') : null,
    jobs: Math.max(1, Number(args.jobs) || 1),
    out: path.resolve(args.out)
  }
}

// 记录的计算样式。盒子位置与尺寸另记在 box 里 (相对格子左上角)
const PROPS = [
  'display',
  'position',
  'flex-direction',
  'align-items',
  'justify-content',
  'gap',
  'margin',
  'padding',
  'border-width',
  'border-style',
  'border-color',
  'border-radius',
  'background-color',
  'background-image',
  'color',
  'opacity',
  'visibility',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-decoration-line',
  'white-space',
  'box-shadow',
  'outline-color',
  'outline-style',
  'outline-width',
  'outline-offset',
  'transform',
  'scale',
  'translate',
  'filter',
  'backdrop-filter',
  'overflow',
  'z-index',
  'cursor'
]

// ---- 以下几个函数在页面里执行 (经 Runtime.evaluate 以源码传入), 不能引用外层变量 ----

// 扣住不放的图 (见 HOLD_URL_PATTERN) 永远不 complete, 不等它们; 等它们的格子挂上 (data-gallery-pending 消失)
function pageReady(theme) {
  return (
    document.documentElement.dataset.galleryReady === '1' &&
    document.readyState === 'complete' &&
    document.fonts.status === 'loaded' &&
    document.documentElement.classList.contains(theme) &&
    !document.querySelector('[data-gallery-pending]') &&
    [...document.images].every(
      (image) =>
        image.complete || image.src.startsWith('http://gallery-hold.invalid/')
    )
  )
}

// 每次进页面装一次: 隐藏插入符、链接不可拖拽、拦掉一切点击 (不跳转; 点击态那一下除外),
// 剪贴板写入换成直接成功的空函数, 记下此刻 body 下已有的子节点
function preparePage() {
  const style = document.createElement('style')
  style.textContent = [
    '*,*::before,*::after{caret-color:transparent!important}',
    'a,img{-webkit-user-drag:none!important}',
    'html{scroll-behavior:auto!important}',
    // 每格单独成层, 只为一件事: 让一格的像素与它在页面上的位置无关。整页一层时, 圆角与阴影的抗锯齿取决于
    // 光栅化分块的接缝落在哪、渐变的抖动取决于文档坐标; 上方有一格变高 (v2 与 v3 常见), 下面所有没改过的
    // 格子都整体下移, 像素跟着变。成层之后格子按自己的坐标光栅化, 整像素地挪动, 截图逐像素相同。
    // 成层用 will-change: opacity, 格子里的文字与图形照常光栅化 (与页面上相同)。不用 will-change: transform:
    // 它把层的光栅比例钉住, 按下缩到 0.97 的按钮是合成器拿原比例的位图缩出来的, 文字与页面上不同;
    // 也不用 transform: 它让格子成为 fixed 定位后代的包含块
    '[data-cell]{will-change:opacity}'
  ].join('')
  document.head.append(style)
  const block = (event) => {
    if (window.__galleryClickThrough) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  if (navigator.clipboard) {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true,
      value: () => Promise.resolve()
    })
  }
  window.addEventListener('click', block, true)
  window.addEventListener('auxclick', block, true)
  window.__gallerySeen = new WeakSet(document.body.children)
  return true
}

function markSeen() {
  window.__gallerySeen = new WeakSet(document.body.children)
  return true
}

// 复位: 失焦、清选区; 返回 body 下新出现的、看得见的弹层个数 (上一个状态没收起来的)
function resetPage() {
  const active = document.activeElement
  if (active && active !== document.body && typeof active.blur === 'function') {
    active.blur()
  }
  getSelection()?.removeAllRanges()
  let leftover = 0
  for (const child of document.body.children) {
    if (window.__gallerySeen.has(child)) continue
    const rects = [child, ...child.querySelectorAll('*')].map((el) =>
      el.getBoundingClientRect()
    )
    if (rects.some((rect) => rect.width > 2 && rect.height > 2)) leftover++
  }
  return leftover
}

// 动画冻结 + 逐帧采样, 连续 3 帧几何与不透明度不变才返回
async function settle({ selector, maxFrames }) {
  const raf = () => new Promise((resolve) => requestAnimationFrame(resolve))
  const freeze = () => {
    let touched = 0
    for (const animation of document.getAnimations()) {
      const timing = animation.effect?.getComputedTiming?.()
      if (timing && timing.endTime === Infinity) {
        if (animation.playState !== 'paused' || animation.currentTime !== 0) {
          animation.pause()
          animation.currentTime = 0
          touched++
        }
      } else if (animation.playState !== 'finished') {
        try {
          animation.finish()
          touched++
        } catch {
          // 已经结束或无法结束的动画, 交给下面的逐帧采样
        }
      }
    }
    return touched
  }
  const scope = () => {
    const cell = selector ? document.querySelector(selector) : null
    const roots = cell ? [cell] : []
    for (const child of document.body.children) {
      if (cell && child.contains(cell)) continue
      roots.push(child)
    }
    return roots
  }
  const signature = () => {
    const parts = []
    for (const root of scope()) {
      for (const el of [root, ...root.querySelectorAll('*')]) {
        const rect = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        parts.push(
          `${rect.x},${rect.y},${rect.width},${rect.height},${style.opacity},${style.transform},${style.scale},${style.backgroundColor}`
        )
      }
    }
    return parts.join('|')
  }
  let last = ''
  let stableFor = 0
  for (let frame = 0; frame < maxFrames; frame++) {
    const touched = freeze()
    await raf()
    const current = signature()
    if (touched === 0 && current === last) {
      stableFor++
      if (stableFor >= 3) return { stable: true, frames: frame + 1 }
    } else {
      stableFor = 0
    }
    last = current
  }
  return { stable: false, frames: maxFrames }
}

// 格子 (或弹窗) 的几何、计算样式、弹层与焦点位置; clip 是截图范围 (文档坐标, 已取整)。
// 截视口时记录 subject 选中的元素所在的整棵子树 (body 下的那一层), 与格子的弹层记在同一处
function inspect({ selector, mode, props, subject }) {
  const round = (value) => Math.round(value * 100) / 100
  const cell = mode === 'cell' ? document.querySelector(selector) : null
  if (mode === 'cell' && !cell) return { missing: true }

  const overlayRoots = []
  const addOverlay = (el) => {
    let top = el
    while (top.parentElement && top.parentElement !== document.body) {
      top = top.parentElement
    }
    if (top.parentElement !== document.body) return
    if (cell && top.contains(cell)) return
    if (!overlayRoots.includes(top)) overlayRoots.push(top)
  }
  const visible = (root) =>
    [root, ...root.querySelectorAll('*')].some((el) => {
      const rect = el.getBoundingClientRect()
      return rect.width > 2 && rect.height > 2
    })
  if (cell) {
    // 弹层经 ARIA 关系找到: 提示 (aria-describedby)、下拉的列表框 (aria-controls / aria-owns)
    for (const el of [cell, ...cell.querySelectorAll('*')]) {
      for (const attr of ['aria-describedby', 'aria-controls', 'aria-owns']) {
        for (const id of (el.getAttribute(attr) ?? '').split(/\s+/)) {
          const target = id ? document.getElementById(id) : null
          if (target && !cell.contains(target)) addOverlay(target)
        }
      }
    }
    // 交互之后 body 下新出现的弹层也算 (ARIA 关系缺失时的兜底)
    for (const child of document.body.children) {
      if (!window.__gallerySeen.has(child) && visible(child)) addOverlay(child)
    }
  } else {
    for (const el of document.querySelectorAll(subject)) {
      addOverlay(el)
    }
  }
  const overlays = overlayRoots.filter(visible)

  const origin = cell ? cell.getBoundingClientRect() : { x: 0, y: 0 }
  const describe = (el, nodePath, out) => {
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    const text = [...el.childNodes]
      .filter((node) => node.nodeType === 3)
      .map((node) => node.textContent)
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60)
    const styles = {}
    for (const prop of props) styles[prop] = style.getPropertyValue(prop)
    const node = {
      path: nodePath,
      tag: el.tagName.toLowerCase(),
      box: [
        round(rect.x - origin.x),
        round(rect.y - origin.y),
        round(rect.width),
        round(rect.height)
      ],
      styles
    }
    const slot = el.getAttribute('data-slot')
    if (slot) node.slot = slot
    const role = el.getAttribute('role')
    if (role) node.role = role
    if (text) node.text = text
    out.push(node)
    for (const pseudo of ['::before', '::after']) {
      const pseudoStyle = getComputedStyle(el, pseudo)
      const content = pseudoStyle.getPropertyValue('content')
      if (content && content !== 'none' && content !== 'normal') {
        const pseudoStyles = {}
        for (const prop of props) {
          pseudoStyles[prop] = pseudoStyle.getPropertyValue(prop)
        }
        out.push({
          path: `${nodePath}${pseudo}`,
          tag: pseudo,
          content,
          styles: pseudoStyles
        })
      }
    }
    // SVG 图标只记根节点: 内部的 path 与描边由像素比对兜住
    if (el.namespaceURI === 'http://www.w3.org/2000/svg') return
    const counters = new Map()
    for (const child of el.children) {
      const tag = child.tagName.toLowerCase()
      if (tag === 'script' || tag === 'style' || tag === 'template') continue
      const childSlot = child.getAttribute('data-slot')
      const key = childSlot ? `${tag}@${childSlot}` : tag
      const index = counters.get(key) ?? 0
      counters.set(key, index + 1)
      describe(child, `${nodePath} › ${key}[${index}]`, out)
    }
  }

  const nodes = []
  if (cell) describe(cell, '(cell)', nodes)
  const overlayNodes = overlays.map((root, index) => {
    const out = []
    describe(root, `(overlay ${index})`, out)
    return out
  })

  // 截图范围: 格子与弹层 (含后代) 的外接矩形, 限制在视口内
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  const grow = (rect) => {
    if (rect.width <= 0 || rect.height <= 0) return
    left = Math.min(left, rect.left)
    top = Math.min(top, rect.top)
    right = Math.max(right, rect.right)
    bottom = Math.max(bottom, rect.bottom)
  }
  // 弹层后代看得见的部分: 被弹层里的滚动容器 (overflow 是 auto / scroll, 如限高滚动的菜单) 裁掉的不算,
  // 否则滚到看不见的行会把截图范围撑到视口边上。overflow: hidden 的祖先不裁: v2 视觉隐藏的 DismissButton
  // 包在 1px 的 hidden 盒子里、伸出弹层, 早先的截图范围一直含着它, 裁掉会让已有的截图范围变小
  const scrolls = (overflow) => overflow === 'auto' || overflow === 'scroll'
  const shownRect = (el, root) => {
    let { left: l, top: t, right: r, bottom: b } = el.getBoundingClientRect()
    for (
      let up = el === root ? null : el.parentElement;
      up;
      up = up.parentElement
    ) {
      const style = getComputedStyle(up)
      const box = up.getBoundingClientRect()
      if (scrolls(style.overflowX)) {
        l = Math.max(l, box.left)
        r = Math.min(r, box.right)
      }
      if (scrolls(style.overflowY)) {
        t = Math.max(t, box.top)
        b = Math.min(b, box.bottom)
      }
      if (up === root) break
    }
    return { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t }
  }
  if (cell) {
    grow(cell.getBoundingClientRect())
    for (const root of overlays) {
      for (const el of [root, ...root.querySelectorAll('*')]) {
        grow(shownRect(el, root))
      }
    }
  } else {
    grow({
      left: 0,
      top: 0,
      right: innerWidth,
      bottom: innerHeight,
      width: innerWidth,
      height: innerHeight
    })
  }
  const clipped =
    left < 0 || top < 0 || right > innerWidth || bottom > innerHeight
  left = Math.max(0, Math.floor(left))
  top = Math.max(0, Math.floor(top))
  right = Math.min(innerWidth, Math.ceil(right))
  bottom = Math.min(innerHeight, Math.ceil(bottom))

  // 别的格子的弹层 (同一页常开的提示) 落进了截图范围: 截图混进了与这一格无关的东西, 记成警告
  let foreignOverlay = false
  if (cell) {
    for (const child of document.body.children) {
      if (foreignOverlay) break
      if (child.contains(cell) || overlays.includes(child)) continue
      foreignOverlay = [child, ...child.querySelectorAll('*')].some((el) => {
        const rect = el.getBoundingClientRect()
        return (
          rect.width > 2 &&
          rect.height > 2 &&
          rect.left < right &&
          rect.right > left &&
          rect.top < bottom &&
          rect.bottom > top
        )
      })
    }
  }

  const active = document.activeElement
  let focus = null
  if (active && active !== document.body) {
    const owner = cell && cell.contains(active) ? cell : null
    focus = owner
      ? 'in-cell'
      : overlays.some((root) => root.contains(active))
        ? 'in-overlay'
        : `outside:${active.tagName.toLowerCase()}`
  }
  return {
    clip: {
      x: left + scrollX,
      y: top + scrollY,
      width: right - left,
      height: bottom - top
    },
    clipped,
    foreignOverlay,
    focus,
    nodes,
    overlays: overlayNodes
  }
}

// ---- 以上在页面里执行 ----

// 按住键期间带上压力: CDP 缺省 force 为 0, 合成出来的 pointerdown 就是 {width 1, height 1, pressure 0,
// detail 0, pointerType mouse}, v2 的 react-aria (@react-aria/utils 3.29) 在所有平台上都把它当成读屏软件的
// 虚拟点击, 不进入按下态 (没有 data-pressed, 也没有 scale)。真实鼠标按住时报 0.5 (Pointer Events 规范)
const mouse = (page, type, x, y, buttons = 0) =>
  page.cdp('Input.dispatchMouseEvent', {
    type,
    x,
    y,
    button: type === 'mouseMoved' && buttons === 0 ? 'none' : 'left',
    buttons,
    clickCount: type === 'mouseMoved' ? 0 : 1,
    force: buttons !== 0 && type !== 'mouseReleased' ? 0.5 : 0,
    pointerType: 'mouse'
  })

// 发往这个主机的请求经 Fetch 扣住、永不放行: 对照页里「加载中」的图 (tools/ui-gallery/app/_families/media.ts
// 的 GALLERY_HOLD_SRC) 一直停在加载中。扣在发出之前, 不占连接, 也不走 DNS
const HOLD_URL_PATTERN = 'http://gallery-hold.invalid/*'

const KEYS = {
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  ArrowRight: {
    key: 'ArrowRight',
    code: 'ArrowRight',
    windowsVirtualKeyCode: 39
  },
  End: { key: 'End', code: 'End', windowsVirtualKeyCode: 35 },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }
}

const press = async (page, name) => {
  if (!KEYS[name]) throw new Error(`KEYS 里没有 ${name}`)
  await page.cdp('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    ...KEYS[name]
  })
  await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...KEYS[name] })
}

// 格子里交互的目标 (悬停 / 按下都对着它的中心): 格子写了 data-target 就是它选中的元素 (选不中直接报错);
// 否则按文档顺序第一个没禁用的可交互元素, 都禁用了就取第一个;
// 不算 aria-hidden 容器里的 (下拉的 HiddenSelect 是给表单与读屏用的影子, 曾因对着它而没有悬停态)。
// 原生 input 可能是视觉隐藏的: 自己是 1px, 或包在 1px、overflow 裁掉的容器里而自己的盒子照常大小
// (v2 滑块的 input 就横跨小半条轨道, 对着它的中心按下会改掉取值)。它或它的祖先里有不到 4px 的,
// 就改对着最外层那个小元素的父元素 (v2 滑块的 thumb)
const targetCenter = (page, selector) =>
  page.evaluate((cellSelector) => {
    const cell = document.querySelector(cellSelector)
    const tiny = (el) => {
      const rect = el.getBoundingClientRect()
      return rect.width < 4 || rect.height < 4
    }
    const disabled = (el) =>
      el.matches(':disabled') ||
      el.closest('[aria-disabled="true"], [data-disabled="true"]') !== null
    const declared = cell.dataset.target
    if (declared && !cell.querySelector(declared)) {
      throw new Error(
        `${cellSelector} 里没有 data-target 选中的元素: ${declared}`
      )
    }
    const candidates = [
      ...cell.querySelectorAll(
        'button, a[href], input, textarea, select, [role="button"], [tabindex]:not([tabindex="-1"])'
      )
    ].filter((el) => !el.closest('[aria-hidden="true"]'))
    let target =
      (declared ? cell.querySelector(declared) : null) ??
      candidates.find((el) => !disabled(el)) ??
      candidates[0] ??
      cell.firstElementChild
    for (
      let el = target;
      el !== cell && el.parentElement;
      el = el.parentElement
    ) {
      if (tiny(el)) target = el.parentElement
    }
    const rect = target.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  }, selector)

// overlay-hover 态鼠标移到的弹层元素 (见 Cells.tsx 的 overlayTarget): 「选择器」或「选择器|文字」,
// 取格子外面、看得见、文字包含它的第一个。选不中直接报错
const overlayTargetCenter = (page, selector, spec) =>
  page.evaluate(
    ({ cellSelector, spec }) => {
      const cell = document.querySelector(cellSelector)
      const bar = spec.indexOf('|')
      const css = bar === -1 ? spec : spec.slice(0, bar)
      const text = bar === -1 ? null : spec.slice(bar + 1)
      const target = [...document.querySelectorAll(css)].find((el) => {
        const rect = el.getBoundingClientRect()
        return (
          !cell.contains(el) &&
          rect.width > 2 &&
          rect.height > 2 &&
          (text === null || el.textContent.includes(text))
        )
      })
      if (!target) {
        throw new Error(`${cellSelector} 打开的弹层里没有 ${spec}`)
      }
      const rect = target.getBoundingClientRect()
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    },
    { cellSelector: selector, spec }
  )

// 格子写了 data-remeasure (见 Cells.tsx 的 remeasure): 弹层停稳之后发一次 visualViewport 的 resize,
// react-aria 的定位按停稳的几何重新量一次, 再等几何稳定。v2 在进场的缩放动画途中量位置, 停下的位置随
// 时机差 1px 以内; 重新量过的位置每次相同
const remeasure = async (page, selector) => {
  await page.evaluate(() => {
    window.visualViewport?.dispatchEvent(new Event('resize'))
    return true
  })
  await page.evaluate(settle, { selector, maxFrames: 60 })
}

const cellSelector = (id) => `[data-cell="${id}"]`

// 每格的拍摄顺序: 静态在前, 按下与点击排在最后。按下会改动元素 (缩放过渡、滑块拖动后的取值、文字抗锯齿),
// 点击会改动组件的状态 (已复制), 排在最后, 同一格按过、点过之后就不再被拍, 其余状态的截图与它们怎么实现无关
const LAST_STATES = ['press', 'click']
const cellStateOrder = (states) => [
  'static',
  ...states.filter((state) => !LAST_STATES.includes(state)),
  ...LAST_STATES.filter((state) => states.includes(state))
]

const shootJob = async (browser, options, theme, viewport, manifest) => {
  const comboName = `${theme}-${viewport.width}x${viewport.height}`
  const comboDir = path.join(options.out, options.label, comboName)
  const page = await browser.newPage()
  await page.cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await page.cdp('Fetch.enable', {
    patterns: [{ urlPattern: HOLD_URL_PATTERN }]
  })
  await page.setViewport(viewport.width, viewport.height)

  const ready = `() => (${pageReady})(${JSON.stringify(theme)})`
  const open = async (pagePath) => {
    const sep = pagePath.includes('?') ? '&' : '?'
    await page.goto(`${options.base}${pagePath}${sep}theme=${theme}`, ready)
    await page.evaluate(() => document.fonts.ready.then(() => true))
    await page.evaluate(preparePage)
  }

  await open('/')
  const entries = await page.evaluate(() =>
    [...document.querySelectorAll('[data-page]')].map((el) => ({
      path: el.dataset.page,
      kind: el.dataset.kind
    }))
  )
  const selected = options.only
    ? entries.filter((entry) =>
        options.only.some((prefix) => entry.path.startsWith(prefix))
      )
    : entries

  const write = (relative, info, pngWriter) => {
    const file = path.join(comboDir, relative)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(`${file}.json`, `${JSON.stringify(info, null, 1)}\n`)
    return pngWriter(`${file}.png`)
  }

  const capture = async (relative, meta, selector, mode, subject = null) => {
    const settled = await page.evaluate(settle, { selector, maxFrames: 180 })
    const info = await page.evaluate(inspect, {
      selector,
      mode,
      props: PROPS,
      subject
    })
    const warnings = []
    if (!settled.stable) warnings.push('unstable')
    if (info.clipped) warnings.push('clipped')
    if (info.foreignOverlay) warnings.push('foreign-overlay')
    if (meta.state === 'focus' && info.focus !== 'in-cell' && mode === 'cell') {
      warnings.push(`focus:${info.focus}`)
    }
    await write(
      relative,
      { ...meta, theme, viewport: comboName, warnings, ...info },
      (file) => page.screenshot(file, info.clip)
    )
    manifest.captures.push({
      combo: comboName,
      file: path.join(comboName, relative),
      ...meta,
      warnings
    })
  }

  for (const entry of selected) {
    const startedAt = Date.now()
    const errorsBefore = page.errors.length
    await open(entry.path)
    let count = 0

    // 页面写了 data-viewports 就只在那几种视口下截 (组件随视口断点变, 别的视口下截到的不是要看的东西)
    const only = await page.evaluate(
      () =>
        document.querySelector('[data-viewports]')?.dataset.viewports ?? null
    )
    if (
      only !== null &&
      !only.split(',').includes(`${viewport.width}x${viewport.height}`)
    ) {
      log(`[${comboName}] ${entry.path}  跳过 (只在 ${only} 下截)`)
      continue
    }

    if (entry.kind === 'viewport') {
      const viewportCase = await page.evaluate(() => {
        const root = document.querySelector('[data-viewport-case]')
        return root
          ? {
              id: root.dataset.viewportCase,
              states: root.dataset.states ? root.dataset.states.split(',') : [],
              // 要等到、要记录的元素: 缺省是弹窗; 顶栏写 nav 与打开的菜单
              subject: root.dataset.subject || '[role="dialog"]',
              waitMs: Number(root.dataset.waitMs) || 0,
              // 焦点态在 Tab 之后再依次按的键 (同格子的 data-keys): 弹窗里的下拉要 Tab 过关闭按钮再展开
              keys: root.dataset.keys ? root.dataset.keys.split(',') : []
            }
          : null
      })
      if (!viewportCase) {
        throw new Error(`${entry.path} 没有 [data-viewport-case]`)
      }
      await page.waitFor(
        (subject) => document.querySelector(subject) !== null,
        viewportCase.subject
      )
      if (viewportCase.waitMs) await sleep(viewportCase.waitMs)
      await mouse(page, 'mouseMoved', 0, 0)
      for (const state of ['static', ...viewportCase.states]) {
        if (state === 'focus') {
          await press(page, 'Tab')
          for (const key of viewportCase.keys) await press(page, key)
        }
        await capture(
          `${viewportCase.id}.${state}`,
          { id: viewportCase.id, kind: 'viewport', state },
          null,
          'viewport',
          viewportCase.subject
        )
        count++
      }
    } else {
      const cells = await page.evaluate(() =>
        [...document.querySelectorAll('[data-cell]')].map((el) => ({
          id: el.dataset.cell,
          states: el.dataset.states ? el.dataset.states.split(',') : [],
          waitMs: Number(el.dataset.waitMs) || 0,
          keys: el.dataset.keys ? el.dataset.keys.split(',') : [],
          openKeys: el.dataset.openKeys
            ? el.dataset.openKeys.split(',')
            : ['ArrowDown'],
          overlayTarget: el.dataset.overlayTarget ?? null,
          remeasure: el.dataset.remeasure !== undefined
        }))
      )
      for (const cell of cells) {
        const selector = cellSelector(cell.id)
        for (const state of cellStateOrder(cell.states)) {
          await mouse(page, 'mouseMoved', 0, 0)
          if ((await page.evaluate(resetPage)) > 0) {
            // 上一个状态的弹层没收起来: 重新打开这一页, 保证每个状态从同一个起点开始
            await open(entry.path)
            await page.evaluate(resetPage)
          }
          await page.evaluate((sel) => {
            document.querySelector(sel).scrollIntoView({
              block: 'center',
              inline: 'nearest',
              behavior: 'instant'
            })
            return true
          }, selector)
          await page.evaluate(markSeen)
          await page.evaluate(settle, { selector, maxFrames: 60 })

          let release = null
          if (state === 'hover' || state === 'press') {
            const center = await targetCenter(page, selector)
            await mouse(page, 'mouseMoved', center.x, center.y)
            if (state === 'press') {
              await mouse(page, 'mousePressed', center.x, center.y, 1)
              release = async () => {
                // 按住拖到左上角再松开: 不在目标上松开, 不触发 onPress / 点击
                await mouse(page, 'mouseMoved', 0, 0, 1)
                await mouse(page, 'mouseReleased', 0, 0)
              }
            }
          } else if (state === 'click' || state === 'overlay-hover') {
            // 在目标上按下、松开: 只放行这一下的点击 (react-aria 从 click 事件触发 onPress)
            const center = await targetCenter(page, selector)
            await mouse(page, 'mouseMoved', center.x, center.y)
            await page.evaluate(() => (window.__galleryClickThrough = true))
            await mouse(page, 'mousePressed', center.x, center.y, 1)
            await mouse(page, 'mouseReleased', center.x, center.y)
            await page.evaluate(() => !(window.__galleryClickThrough = false))
            if (state === 'overlay-hover') {
              // 弹层的进场动画走完、几何稳定了再找元素, 鼠标才落在它停下来的位置上
              await page.evaluate(settle, { selector, maxFrames: 60 })
              if (cell.remeasure) await remeasure(page, selector)
              if (!cell.overlayTarget) {
                throw new Error(
                  `${cell.id} 有 overlay-hover 态但没写 overlayTarget`
                )
              }
              const point = await overlayTargetCenter(
                page,
                selector,
                cell.overlayTarget
              )
              await mouse(page, 'mouseMoved', point.x, point.y)
            }
          } else if (state === 'focus' || state === 'open') {
            await page.evaluate((sel) => {
              const caption = document
                .querySelector(sel)
                .closest('figure')
                .querySelector('figcaption')
              caption.focus()
              return true
            }, selector)
            await press(page, 'Tab')
            if (state === 'open') {
              for (const key of cell.openKeys) await press(page, key)
            }
            if (state === 'focus') {
              for (const key of cell.keys) await press(page, key)
            }
          }
          if (cell.remeasure && state !== 'overlay-hover') {
            await page.evaluate(settle, { selector, maxFrames: 60 })
            await remeasure(page, selector)
          }
          // 格子写了 data-wait-ms: 交互之后、截图之前再等这么久。等的是逐帧采样看不出还没来的变化
          // (带 delay 的提示、进入视口才就位的分页高亮), 见 Cells.tsx 的 waitMs
          if (cell.waitMs) await sleep(cell.waitMs)

          await capture(
            `${cell.id}.${state}`,
            { id: cell.id, kind: 'cell', state },
            selector,
            'cell'
          )
          count++
          if (release) {
            await release()
            // 松开之后 scale 等过渡还在往回走: 走完、几何稳定了才进下一步
            await page.evaluate(settle, { selector, maxFrames: 60 })
          }
          if (state === 'open' || state === 'overlay-hover') {
            await press(page, 'Escape')
            for (let i = 0; i < 20; i++) {
              await page.evaluate(settle, { selector, maxFrames: 30 })
              if ((await page.evaluate(resetPage)) === 0) break
              await sleep(50)
            }
          }
        }
      }
    }

    const errors = page.errors.slice(errorsBefore)
    if (errors.length > 0) {
      manifest.pageErrors.push({ combo: comboName, page: entry.path, errors })
    }
    log(
      `[${comboName}] ${entry.path}  ${count} 张  ${((Date.now() - startedAt) / 1000).toFixed(1)}s${errors.length ? `  页面报错 ${errors.length}` : ''}`
    )
  }
  await page.close()
}

const main = async () => {
  const options = parseArgs(process.argv.slice(2))
  const labelDir = path.join(options.out, options.label)
  if (fs.existsSync(labelDir)) {
    // 只覆盖本脚本写出的目录 (有 manifest.json), 别的东西不碰
    if (!fs.existsSync(path.join(labelDir, 'manifest.json'))) {
      throw new Error(`${labelDir} 已存在且不是本脚本的输出, 换一个 --label`)
    }
    fs.rmSync(labelDir, { recursive: true, force: true })
  }
  fs.mkdirSync(labelDir, { recursive: true })
  // 先写一个占位清单: 中途失败的输出也认得出是本脚本写的, 下次同名重拍可以覆盖
  fs.writeFileSync(
    path.join(labelDir, 'manifest.json'),
    `${JSON.stringify({ label: options.label, incomplete: true })}\n`
  )

  const profileDir = path.join(
    options.out,
    '.chrome-profiles',
    `${options.label}-${process.pid}`
  )
  const browser = await launch({ profileDir, timeout: 60000 })
  const manifest = {
    label: options.label,
    base: options.base,
    startedAt: new Date().toISOString(),
    themes: options.themes,
    viewports: options.viewports.map((v) => `${v.width}x${v.height}`),
    only: options.only,
    captures: [],
    pageErrors: []
  }
  const startedAt = Date.now()
  try {
    const combos = options.themes.flatMap((theme) =>
      options.viewports.map((viewport) => ({ theme, viewport }))
    )
    const queue = [...combos]
    const worker = async () => {
      for (let combo = queue.shift(); combo; combo = queue.shift()) {
        await shootJob(browser, options, combo.theme, combo.viewport, manifest)
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(options.jobs, combos.length) }, worker)
    )
  } finally {
    await browser.close()
  }
  manifest.captures.sort((a, b) => a.file.localeCompare(b.file))
  manifest.finishedAt = new Date().toISOString()
  fs.writeFileSync(
    path.join(labelDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 1)}\n`
  )
  const warned = manifest.captures.filter((c) => c.warnings.length > 0)
  log(
    `完成: ${manifest.captures.length} 张, 用时 ${((Date.now() - startedAt) / 1000).toFixed(0)}s → ${labelDir}`
  )
  if (warned.length > 0) {
    log(`带警告的截图 ${warned.length} 张:`)
    for (const capture of warned.slice(0, 40)) {
      log(`  ${capture.file}  ${capture.warnings.join(', ')}`)
    }
  }
  if (manifest.pageErrors.length > 0) {
    log(`页面报错:`)
    for (const entry of manifest.pageErrors) {
      log(`  [${entry.combo}] ${entry.page}: ${entry.errors.join(' / ')}`)
    }
  }
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error}\n`)
  process.exit(1)
})
