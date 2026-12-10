'use client'

// HeroUI 的 Modal 族。调用点 (服务端与客户端模块都一样) 从这里拿, 不直接从 '@heroui/react' 导入
// (lint 的 kun/inv-heroui-06): 换 HeroUI 的实现时只改 components/ui/ 这一层。
// 服务端图里的模块经这个 'use client' 模块拿到的确定是客户端引用
// (理由与执法在 __tests__/server-graph-heroui.test.ts)。
// 写成先 import 再 export: 'use client' 模块的导出要逐个列出来
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '@heroui/react'

export { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader }
