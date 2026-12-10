// 比对两次 shoot.mjs 的输出 (同一套格子与状态):
//
//   node tools/ui-gallery/scripts/compare.mjs <labelA> <labelB> [--out <dir>] [--channel-tolerance 0] [--max-lines 30] [--only /button,/card]
//
// --only 与 shoot.mjs 的同名参数一样按页面路径的前缀挑族 (格子 id 以族名开头), 只比挑中的截图;
// 报告目录带上挑选的后缀, 不覆盖全量比对的报告。
// 每张截图: 像素差 (不同像素的个数, 非零时写一张差异图)、DOM 形状差 (只在一边出现的节点路径)、
// 计算样式差 (同一路径的节点逐属性比, 例如 `button/matrix/primary-flat.hover › button[0] › span[0]: font-weight 400 → 500`)。
// v2 与 v3 的 DOM 结构可以不同: 先比格子根节点, 再比两边路径都在的后代; 对不上的部分只报形状差, 以像素比对为准。
// 输出: <out>/compare/<A>__<B>/report.md、report.json 与 diff/ 下的差异图。有任何差异时退出码为 1。
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_OUT } from './out.mjs'
import { readPng, writePng } from './png.mjs'

const log = (line) => process.stdout.write(`${line}\n`)

const parseArgs = (argv) => {
  const positional = []
  const options = {
    out: DEFAULT_OUT,
    channelTolerance: 0,
    maxLines: 30,
    only: null
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--out') options.out = path.resolve(argv[++i])
    else if (arg === '--channel-tolerance') {
      options.channelTolerance = Number(argv[++i])
    } else if (arg === '--max-lines') options.maxLines = Number(argv[++i])
    else if (arg === '--only') {
      options.only = argv[++i].split(',').filter(Boolean)
    } else if (arg.startsWith('--')) throw new Error(`未知参数: ${arg}`)
    else positional.push(arg)
  }
  if (positional.length !== 2) {
    throw new Error('用法: compare.mjs <labelA> <labelB> [--out <dir>]')
  }
  return { ...options, labelA: positional[0], labelB: positional[1] }
}

const readManifest = (dir) => {
  const file = path.join(dir, 'manifest.json')
  if (!fs.existsSync(file)) throw new Error(`没有 ${file}`)
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (manifest.incomplete) throw new Error(`${dir} 是中途失败的输出`)
  return manifest
}

// 差异图: A 的灰度淡化底图上, 不同的像素标红。尺寸不同时左右拼出 A | B (中间与空白处是品红)
const writeDiffImage = (file, a, b, mask) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (!mask) {
    const width = a.width + b.width + 8
    const height = Math.max(a.height, b.height)
    const data = Buffer.alloc(width * height * 4)
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255
      data[i + 2] = 255
      data[i + 3] = 255
    }
    for (const [image, left] of [
      [a, 0],
      [b, a.width + 8]
    ]) {
      for (let y = 0; y < image.height; y++) {
        image.data.copy(
          data,
          (y * width + left) * 4,
          y * image.width * 4,
          (y + 1) * image.width * 4
        )
      }
    }
    writePng(file, { width, height, data })
    return
  }
  const data = Buffer.alloc(a.data.length)
  for (let i = 0; i < a.data.length; i += 4) {
    if (mask[i / 4]) {
      data[i] = 255
    } else {
      const gray = Math.round(
        (a.data[i] * 0.3 + a.data[i + 1] * 0.59 + a.data[i + 2] * 0.11) * 0.35 +
          255 * 0.65
      )
      data[i] = gray
      data[i + 1] = gray
      data[i + 2] = gray
    }
    data[i + 3] = 255
  }
  writePng(file, { width: a.width, height: a.height, data })
}

const comparePixels = (fileA, fileB, diffFile, tolerance) => {
  const a = readPng(fileA)
  const b = readPng(fileB)
  if (a.width !== b.width || a.height !== b.height) {
    writeDiffImage(diffFile, a, b, null)
    return {
      pixels: a.width * a.height,
      size: `${a.width}×${a.height} → ${b.width}×${b.height}`
    }
  }
  const mask = new Uint8Array(a.width * a.height)
  let pixels = 0
  for (let i = 0; i < a.data.length; i += 4) {
    if (
      Math.abs(a.data[i] - b.data[i]) > tolerance ||
      Math.abs(a.data[i + 1] - b.data[i + 1]) > tolerance ||
      Math.abs(a.data[i + 2] - b.data[i + 2]) > tolerance ||
      Math.abs(a.data[i + 3] - b.data[i + 3]) > tolerance
    ) {
      mask[i / 4] = 1
      pixels++
    }
  }
  if (pixels > 0) writeDiffImage(diffFile, a, b, mask)
  return { pixels, size: null }
}

const byPath = (nodes) => new Map(nodes.map((node) => [node.path, node]))

const fmtBox = (box) => `[${box.join(', ')}]`

// 两组节点 (格子或一个弹层) 的形状差与样式差
const compareNodes = (nodesA, nodesB, prefix) => {
  const mapA = byPath(nodesA)
  const mapB = byPath(nodesB)
  const shape = []
  for (const key of mapA.keys()) {
    if (!mapB.has(key)) shape.push(`- ${prefix}${key}`)
  }
  for (const key of mapB.keys()) {
    if (!mapA.has(key)) shape.push(`+ ${prefix}${key}`)
  }
  const styles = []
  for (const [key, a] of mapA) {
    const b = mapB.get(key)
    if (!b) continue
    if (a.tag !== b.tag) styles.push(`${prefix}${key}: tag ${a.tag} → ${b.tag}`)
    if (a.box && b.box && a.box.join() !== b.box.join()) {
      styles.push(`${prefix}${key}: box ${fmtBox(a.box)} → ${fmtBox(b.box)}`)
    }
    if ((a.text ?? '') !== (b.text ?? '')) {
      styles.push(`${prefix}${key}: text "${a.text ?? ''}" → "${b.text ?? ''}"`)
    }
    const props = new Set([...Object.keys(a.styles), ...Object.keys(b.styles)])
    for (const prop of props) {
      const va = a.styles[prop] ?? '(无)'
      const vb = b.styles[prop] ?? '(无)'
      if (va !== vb) styles.push(`${prefix}${key}: ${prop} ${va} → ${vb}`)
    }
  }
  return { shape, styles }
}

const main = async () => {
  const options = parseArgs(process.argv.slice(2))
  const dirA = path.join(options.out, options.labelA)
  const dirB = path.join(options.out, options.labelB)
  const manifestA = readManifest(dirA)
  const manifestB = readManifest(dirB)
  const onlySuffix = options.only
    ? `--${options.only.map((prefix) => prefix.replace(/^\//, '').replaceAll('/', '_')).join('+')}`
    : ''
  const reportDir = path.join(
    options.out,
    'compare',
    `${options.labelA}__${options.labelB}${onlySuffix}`
  )
  if (fs.existsSync(reportDir)) {
    fs.rmSync(reportDir, { recursive: true, force: true })
  }
  fs.mkdirSync(reportDir, { recursive: true })

  const picked = (capture) =>
    !options.only ||
    options.only.some((prefix) => `/${capture.id}`.startsWith(prefix))
  const filesA = new Map(
    manifestA.captures.filter(picked).map((c) => [c.file, c])
  )
  const filesB = new Map(
    manifestB.captures.filter(picked).map((c) => [c.file, c])
  )
  const results = []
  const missing = []
  for (const file of filesA.keys()) {
    if (!filesB.has(file)) missing.push(`只在 ${options.labelA}: ${file}`)
  }
  for (const file of filesB.keys()) {
    if (!filesA.has(file)) missing.push(`只在 ${options.labelB}: ${file}`)
  }

  for (const [file, capture] of filesA) {
    if (!filesB.has(file)) continue
    const jsonA = JSON.parse(
      fs.readFileSync(path.join(dirA, `${file}.json`), 'utf8')
    )
    const jsonB = JSON.parse(
      fs.readFileSync(path.join(dirB, `${file}.json`), 'utf8')
    )
    const pixel = comparePixels(
      path.join(dirA, `${file}.png`),
      path.join(dirB, `${file}.png`),
      path.join(reportDir, 'diff', `${file}.png`),
      options.channelTolerance
    )
    const cell = compareNodes(jsonA.nodes ?? [], jsonB.nodes ?? [], '')
    const shape = [...cell.shape]
    const styles = [...cell.styles]
    const overlayCount = Math.max(
      jsonA.overlays?.length ?? 0,
      jsonB.overlays?.length ?? 0
    )
    if ((jsonA.overlays?.length ?? 0) !== (jsonB.overlays?.length ?? 0)) {
      shape.push(
        `弹层个数 ${jsonA.overlays?.length ?? 0} → ${jsonB.overlays?.length ?? 0}`
      )
    }
    for (let i = 0; i < overlayCount; i++) {
      const overlay = compareNodes(
        jsonA.overlays?.[i] ?? [],
        jsonB.overlays?.[i] ?? [],
        ''
      )
      shape.push(...overlay.shape)
      styles.push(...overlay.styles)
    }
    if (jsonA.focus !== jsonB.focus) {
      styles.push(`焦点位置 ${jsonA.focus} → ${jsonB.focus}`)
    }
    const warnings = [
      ...new Set([...(jsonA.warnings ?? []), ...(jsonB.warnings ?? [])])
    ]
    results.push({
      file,
      family: capture.id.split('/')[0],
      state: capture.state,
      pixels: pixel.pixels,
      size: pixel.size,
      shape,
      styles,
      warnings
    })
  }

  const differs = (r) =>
    r.pixels > 0 || r.size || r.shape.length > 0 || r.styles.length > 0
  const changed = results.filter(differs)

  // 汇总表: 按族、按状态各一张 (状态表看按下、聚焦这类交互态是否稳定)
  const summarize = (title, keyOf, order = () => 0) => {
    const rows = new Map()
    for (const r of results) {
      const key = keyOf(r)
      const row = rows.get(key) ?? {
        captures: 0,
        pixel: 0,
        style: 0,
        shape: 0,
        warned: 0
      }
      row.captures++
      if (r.pixels > 0 || r.size) row.pixel++
      if (r.styles.length > 0) row.style++
      if (r.shape.length > 0) row.shape++
      if (r.warnings.length > 0) row.warned++
      rows.set(key, row)
    }
    return [
      `| ${title} | 截图 | 像素不同 | 样式不同 | 结构不同 | 带警告 |`,
      '| --- | ---: | ---: | ---: | ---: | ---: |',
      ...[...rows]
        .sort(([a], [b]) => order(a) - order(b))
        .map(
          ([key, row]) =>
            `| ${key} | ${row.captures} | ${row.pixel} | ${row.style} | ${row.shape} | ${row.warned} |`
        )
    ]
  }
  const STATE_ORDER = ['static', 'hover', 'focus', 'press', 'open']
  const table = summarize('族', (r) => r.family)
  const stateTable = summarize(
    '状态',
    (r) => r.state,
    (state) => STATE_ORDER.indexOf(state) + 1 || STATE_ORDER.length + 1
  )

  const lines = [
    `# ${options.labelA} → ${options.labelB}`,
    '',
    `比对 ${results.length} 张, 有差异 ${changed.length} 张, 只在一边的 ${missing.length} 张。像素容差 (每通道) ${options.channelTolerance}。${options.only ? ` 只比 ${options.only.join(', ')}。` : ''}`,
    '',
    ...table,
    '',
    ...stateTable,
    ''
  ]
  if (missing.length > 0) {
    lines.push('## 只在一边', '', ...missing.map((m) => `- ${m}`), '')
  }
  for (const r of changed) {
    lines.push(`## ${r.file}`, '')
    lines.push(
      `- 像素: ${r.size ? `尺寸 ${r.size}` : `${r.pixels} 个不同`}${r.pixels > 0 || r.size ? ` (diff/${r.file}.png)` : ''}`
    )
    if (r.warnings.length > 0) lines.push(`- 警告: ${r.warnings.join(', ')}`)
    const id = r.file.split(path.sep).slice(1).join('/')
    for (const [title, items] of [
      ['结构', r.shape],
      ['样式', r.styles]
    ]) {
      if (items.length === 0) continue
      lines.push(`- ${title} (${items.length}):`)
      for (const item of items.slice(0, options.maxLines)) {
        lines.push(`  - \`${id} › ${item}\``)
      }
      if (items.length > options.maxLines) {
        lines.push(
          `  - …… 另有 ${items.length - options.maxLines} 条 (见 report.json)`
        )
      }
    }
    lines.push('')
  }
  fs.writeFileSync(path.join(reportDir, 'report.md'), `${lines.join('\n')}\n`)
  fs.writeFileSync(
    path.join(reportDir, 'report.json'),
    `${JSON.stringify({ labelA: options.labelA, labelB: options.labelB, only: options.only, missing, results: changed }, null, 1)}\n`
  )

  for (const line of table) log(line)
  log('')
  for (const line of stateTable) log(line)
  log('')
  log(
    `比对 ${results.length} 张: 有差异 ${changed.length} 张, 只在一边 ${missing.length} 张 → ${path.join(reportDir, 'report.md')}`
  )
  for (const r of changed.slice(0, 20)) {
    const first = r.styles[0] ?? r.shape[0] ?? ''
    log(
      `  ${r.file}  像素 ${r.size ?? r.pixels}  样式 ${r.styles.length}  结构 ${r.shape.length}${first ? `  例: ${first}` : ''}`
    )
  }
  if (changed.length > 20) log(`  …… 另有 ${changed.length - 20} 张`)
  process.exitCode = changed.length > 0 || missing.length > 0 ? 1 : 0
}

main().catch((error) => {
  process.stderr.write(`${error.stack ?? error}\n`)
  process.exit(2)
})
