// 把焦点停到一个本身不可聚焦的容器上, 之后按 Tab 从它里面的第一个控件继续。用在「跳到正文」
// (components/kun/SkipLink.tsx) 与列表重试之后 (components/kun/ListError.tsx)。
//
// 容器只是临时可聚焦: 长期留着 tabindex 的话, 点里面的空白处或文字会让它拿到焦点, 顺序导航的
// 起点被拉回容器开头
export const kunParkFocus = (container: HTMLElement) => {
  if (!container.hasAttribute('tabindex')) {
    container.setAttribute('tabindex', '-1')
    // 切到别的窗口或标签页也会给它派发 blur, 那时焦点其实还在它身上: 只在焦点真的移走时还原
    const restore = () => {
      if (document.activeElement === container) {
        return
      }
      container.removeAttribute('tabindex')
      container.removeEventListener('blur', restore)
    }
    container.addEventListener('blur', restore)
  }
  // 滚动归调用方: 列表重试时人刚按过这里的按钮, 不需要滚
  container.focus({ preventScroll: true })
}
