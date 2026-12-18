import { execSync } from 'child_process'

// 构建的类型检查 (package.json 的 build 在 next build 之前跑它)。next build 自带的那一遍按 typescript
// 这个包名找命令行, 两份并存时拿到的是 TypeScript 6 的 tsc6 (见 AGENTS.md「Runtime/Tooling Preferences」),
// next.config.ts 把它关了, 改由这里用 tsc (TypeScript 7) 做: 少了这一步, 构建就不做任何类型检查。
// KUN_DEPLOY_BUILD_SKIP_CHECKS=true 跳过 (本地 A/B 用, 部署链不注入)
if (process.env.KUN_DEPLOY_BUILD_SKIP_CHECKS !== 'true') {
  // 路由类型与校验文件 (<distDir>/types) 只有 next 会生成, next build 自带的检查查的也是它们。
  // NODE_ENV 与紧接着的 next build 取同一个值: next typegen 同样要加载 next.config.ts
  execSync('next typegen', {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' }
  })
  // 不带增量: 每次从头查, 不取检出里上一次留下的 tsconfig.tsbuildinfo
  // (next build 自带的那一遍在部署链上也是每次从头查: 它的缓存在每次构建前清掉的构建目录里)
  execSync('tsc --noEmit --incremental false', { stdio: 'inherit' })
}
