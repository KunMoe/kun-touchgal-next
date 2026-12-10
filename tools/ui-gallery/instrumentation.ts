// 对照页自己的 instrumentation (什么也不做)。没有这个文件时, Turbopack 把仓库根的
// instrumentation.ts 打进对照页 (Next 16.5 实测), 它在启动时校验站点的环境变量,
// 对照页不读 .env, 校验不过就以退出码 1 退出
export function register() {}
