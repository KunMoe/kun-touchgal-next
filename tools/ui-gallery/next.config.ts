// 组件对照页: 一个独立的小 Next 项目, 复用仓库的 node_modules 与源码 (components/、styles/)。
// 用来逐格证明 components/ui 换成自己的实现 (react-aria + 冻结的 v2 类名表) 之后, 界面与 v2 一致。
// 在仓库根目录运行:
//   ./node_modules/.bin/next dev tools/ui-gallery --hostname 127.0.0.1 --port 3330
//   ./node_modules/.bin/next build tools/ui-gallery
//   ./node_modules/.bin/next start tools/ui-gallery --hostname 127.0.0.1 --port 3331
// 截图与对比: tools/ui-gallery/scripts/shoot.mjs、compare.mjs (用法写在各自文件头)
import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

const config: NextConfig = {
  devIndicators: false,
  // 组件源码在项目目录之外 (../../components/**), Turbopack 的根要放到仓库根才解析得到
  turbopack: {
    root: fileURLToPath(new URL('../..', import.meta.url))
  },
  // 类型检查交给仓库根的 tsc (它也收 tools/ui-gallery/**)。构建时再查一遍只会让并行改动中的
  // 别处文件把对照页的构建拦下来, 而对照页要的是渲染结果
  typescript: {
    ignoreBuildErrors: true
  }
}

export default config
