import { loadKunPostIndex, readKunPostContent } from './postIndex'
import type { KunPostEntry } from './postIndex'
import type { KunBlog, KunPostMetadata } from './types'

const toKunPostMetadata = ({
  slug,
  frontmatter,
  textCount
}: KunPostEntry): KunPostMetadata => ({
  title: frontmatter.title,
  banner: frontmatter.banner,
  date: frontmatter.date,
  description: frontmatter.description,
  textCount,
  slug,
  path: slug
})

export const getAllPosts = (): KunPostMetadata[] =>
  loadKunPostIndex().map(toKunPostMetadata)

export const getPostBySlug = (slug: string): KunBlog => {
  const entry = loadKunPostIndex().find((post) => post.slug === slug)
  if (!entry) {
    throw new Error(`posts/ 下没有这篇文章: ${slug}`)
  }

  return {
    slug,
    content: readKunPostContent(entry),
    frontmatter: entry.frontmatter
  }
}

export const getAdjacentPosts = (currentSlug: string) => {
  const posts = getAllPosts()
  const currentIndex = posts.findIndex((post) => post.slug === currentSlug)

  return {
    prev: currentIndex > 0 ? posts[currentIndex - 1] : null,
    next: currentIndex < posts.length - 1 ? posts[currentIndex + 1] : null
  }
}
