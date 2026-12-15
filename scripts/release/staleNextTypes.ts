import { rmSync } from 'fs'
import path from 'path'

// deploy 构建输出到 .next-deploy, 但 tsconfig 同时收 .next 与 .next-deploy 下的类型产物。
// 检出里遗留的 .next/types 可能还是旧版本 (或 next dev) 生成的, 其中的 route validator
// 会引用已经删除的路由, tsc 随即将它一起检查而失败。Next 只重建当前 distDir 下的那份,
// 所以构建之前清掉 .next 里的类型产物; 不清整个 .next, 旧布局回退仍可能从中取运行时文件。
export const removeStaleNextTypegen = (repoDir: string) => {
  rmSync(path.join(repoDir, '.next', 'types'), {
    recursive: true,
    force: true
  })
  rmSync(path.join(repoDir, '.next', 'dev', 'types'), {
    recursive: true,
    force: true
  })
}
