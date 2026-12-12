import { kunScrollBehavior } from '~/utils/kunMotion'

export const scrollIntoComment = (id: number | null) => {
  if (id === null) {
    return
  }

  const targetComment = document.getElementById(`comment-${id}`)
  if (targetComment) {
    targetComment.scrollIntoView({
      behavior: kunScrollBehavior(),
      block: 'center'
    })
    targetComment.classList.add('bg-default-100')
    setTimeout(() => {
      targetComment.classList.remove('bg-default-100')
    }, 2000)
  }
}
