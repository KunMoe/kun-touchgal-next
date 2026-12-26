// import { fileURLToPath } from 'url'
// 只为副作用导入: 读 .env 并校验 (构建期的环境闸门, 不过就不构建), 它导出的值这里不用
import './validations/dotenv-check'
import { kunImagesConfig } from './config/image-optimizer'
import { kunReactAriaLocaleRules } from './config/react-aria-locales'
import { kunRscCacheHeaders } from './config/rsc-cache-headers'
import { kunSecurityHeaders } from './config/security-headers'
import { KUN_PROXY_BODY_CLONE_LIMIT } from './constants/bodyBudget'
import type { NextConfig } from 'next'

// const __filename = fileURLToPath(import.meta.url)
// const __dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  distDir: process.env.KUN_NEXT_DIST_DIR ?? '.next',
  devIndicators: false,
  pageExtensions: ['ts', 'tsx', 'js', 'jsx'],
  transpilePackages: ['next-mdx-remote'],
  // next build 自带的类型检查关着: 它按 typescript 这个包名找命令行, 拿到的是 TypeScript 6 的 tsc6。
  // 构建的类型检查由 scripts/buildTypecheck.ts 在 next build 之前用 TypeScript 7 做 (package.json 的 build):
  // 构建只经 pnpm build, 不要直接调 next build
  typescript: {
    ignoreBuildErrors: true
  },
  // 图片优化端点 /_next/image 是关着的: 理由与重新打开的前提在 config/image-optimizer.ts, 这里不另加条目
  images: kunImagesConfig,
  // react-aria 的读屏文案只留站点用的语言, 理由与护栏在 config/react-aria-locales.ts
  turbopack: {
    rules: { ...kunReactAriaLocaleRules }
  },

  output: 'standalone',
  // Turbopack 的文件追踪看不见 sharp .node 二进制 dlopen 的 libvips 动态库, 须显式包含。
  // posts/ 下的文章是运行期读的内容 (首页轮播、站点地图经 lib/mdx/postIndex.ts): 也显式包含, 不靠追踪对
  // 读文件写法的推断; 进没进 standalone 由 postbuild 的自检断言 (scripts/release/verify.ts)。
  // 排除项是兜底: 现在没有会让整个项目被追踪进 standalone 的文件访问;
  // 以后再出现认不出目标的文件访问时, 私有内容也不会被带进去。
  // .env 不在排除之列: 那是 Next writeStandaloneDirectory 的刻意复制, 与追踪无关且 webpack 时代已如此
  outputFileTracingIncludes: {
    '*': ['node_modules/.pnpm/@img+sharp-libvips-*/**', 'posts/**/*.mdx']
  },
  // @esbuild 那一条不是私有内容: capjs-core 依赖 esbuild, 追踪除了带上 esbuild 自己目录下指向平台包的软链,
  // 还会带上 pnpm 提升目录里的同名软链。依赖树里有两个 esbuild 时, 提升的那条指向哪个版本随安装历史而定
  // (全新安装与原地升级不同), 指向没被追踪的那个版本, 它在 standalone 里就是悬空的, 发布自检不过。
  // esbuild 用不到这条软链
  outputFileTracingExcludes: {
    '*': [
      'docs/**',
      'migration/backup/**',
      '.playwright-mcp/**',
      'node_modules/.pnpm/node_modules/@esbuild/**'
    ]
  },
  serverExternalPackages: [
    'oidc-provider',
    'capjs-core',
    '@prisma/orm-postgres',
    '@prisma/orm-family-sql',
    '@prisma/orm-framework',
    '@prisma/orm-target-postgres'
  ],
  headers: async () => [...kunRscCacheHeaders, ...kunSecurityHeaders],
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ['framer-motion'],
    // 命中 proxy matcher 的请求体在交给 handler 之前被收完并截断在这个数 (取值与默认值相同, 只是让它归仓库):
    // 各入口的字节预算与截断的文案都按它算, 理由与不要调大的原因见 constants/bodyBudget.ts
    proxyClientMaxBodySize: KUN_PROXY_BODY_CLONE_LIMIT
    // turbotrace: {
    //   logLevel: 'error',
    //   logDetail: false,
    //   contextDirectory: path.join(__dirname, '/'),
    //   memoryLimit: 1024
    // }
  }
}

export default nextConfig
