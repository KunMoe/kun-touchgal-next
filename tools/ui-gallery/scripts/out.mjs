import path from 'node:path'
import { fileURLToPath } from 'node:url'

// shoot.mjs 与 compare.mjs 共用的缺省输出目录: tools/ui-gallery/scripts → 工作树根 → 旁边的 gallery-out
// (docs/tmp/heroui-v3/gallery-out)。对照页挪到别的检出里时用 --out 指定
export const DEFAULT_OUT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../gallery-out'
)
