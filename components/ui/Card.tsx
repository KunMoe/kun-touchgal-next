'use client'

// 服务端组件里用的 HeroUI Card。服务端图里的模块不直接导入 @heroui/* (由
// __tests__/server-graph-heroui.test.ts 执法): 经这个 'use client' 模块拿到的是客户端引用,
// @heroui/react 的 barrel 不在服务端求值。客户端模块照旧直接从 '@heroui/react' 导入。
// 写成先 import 再 export: 'use client' 模块的导出要逐个列出来
import { Card, CardBody, CardFooter, CardHeader } from '@heroui/react'

export { Card, CardBody, CardFooter, CardHeader }
