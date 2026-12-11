import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from '../Drawer'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '../Modal'
import { withChildren } from './markup'

// 服务端只能看到「浮层不出」这一面: 开合、焦点、inert、滚动锁与动画在浏览器里核对 (浮层行为基线)
const modalWith = (isOpen: boolean) =>
  withChildren(
    Modal,
    { isOpen, onOpenChange: () => undefined, size: '2xl' },
    withChildren(
      ModalContent,
      {},
      withChildren(ModalHeader, {}, '标题'),
      withChildren(ModalBody, {}, '正文'),
      withChildren(ModalFooter, {}, '页脚')
    )
  )

describe('Modal', () => {
  it('开着也不在服务端渲染 (Overlay 在服务端与水合那一遍返回 null), 关着同样什么也不出', () => {
    expect(renderToStaticMarkup(modalWith(true))).toBe('')
    expect(renderToStaticMarkup(modalWith(false))).toBe('')
  })

  it('ModalContent 不在 Modal / Drawer 里时报中文错误', () => {
    expect(() =>
      renderToStaticMarkup(withChildren(ModalContent, {}, 'x'))
    ).toThrow('ModalContent 要写在 <Modal> 或 <Drawer> 里')
  })

  it('页眉 / 正文 / 页脚不在 ModalContent 里时报中文错误', () => {
    for (const part of [ModalHeader, ModalBody, ModalFooter]) {
      expect(() =>
        renderToStaticMarkup(
          withChildren(Modal, { isOpen: true }, createElement(part, null, 'x'))
        )
      ).toThrow(
        'ModalHeader / ModalBody / ModalFooter 要写在 <ModalContent> 里'
      )
    }
  })
})

describe('Drawer', () => {
  it('开着也不在服务端渲染', () => {
    const markup = renderToStaticMarkup(
      withChildren(
        Drawer,
        {
          isOpen: true,
          onOpenChange: () => undefined,
          placement: 'left',
          size: 'xs'
        },
        withChildren(
          DrawerContent,
          {},
          withChildren(DrawerHeader, {}, '标题'),
          withChildren(DrawerBody, {}, '正文')
        )
      )
    )
    expect(markup).toBe('')
  })
})
