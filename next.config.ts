// import { fileURLToPath } from 'url'
// 只为副作用导入: 读 .env 并校验 (构建期的环境闸门, 不过就不构建), 它导出的值这里不用
import './validations/dotenv-check'
import { kunImagesConfig } from './config/image-optimizer'
import { kunRscCacheHeaders } from './config/rsc-cache-headers'
import { kunSecurityHeaders } from './config/security-headers'
import { KUN_PROXY_BODY_CLONE_LIMIT } from './constants/bodyBudget'
import type { NextConfig } from 'next'

// const __filename = fileURLToPath(import.meta.url)
// const __dirname = path.dirname(__filename)

const skipDeployBuildChecks =
  process.env.KUN_DEPLOY_BUILD_SKIP_CHECKS === 'true'

const nextConfig: NextConfig = {
  distDir: process.env.KUN_NEXT_DIST_DIR ?? '.next',
  devIndicators: false,
  pageExtensions: ['ts', 'tsx', 'js', 'jsx'],
  transpilePackages: ['next-mdx-remote'],
  typescript: {
    ignoreBuildErrors: skipDeployBuildChecks
  },
  // 图片优化端点 /_next/image 是关着的: 理由与重新打开的前提在 config/image-optimizer.ts, 这里不另加条目
  images: kunImagesConfig,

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
  outputFileTracingExcludes: {
    '*': ['docs/**', 'migration/backup/**', '.playwright-mcp/**']
  },
  serverExternalPackages: ['oidc-provider', 'capjs-core'],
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
