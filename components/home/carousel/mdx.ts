import { loadKunPostIndex } from '~/lib/mdx/postIndex'
import type { KunPostEntry } from '~/lib/mdx/postIndex'

export interface HomeCarouselMetadata {
  title: string
  banner: string
  description: string
  date: string
  authorName: string
  authorAvatar: string
  pin: boolean
  directory: string
  link: string
}

// 首页轮播放置顶的文章: 先后与链接都取自索引。directory 是文章所在目录的名字 (末段),
// 卡片拿它查目录的中文名
export const toKunCarouselPosts = (
  index: readonly KunPostEntry[]
): HomeCarouselMetadata[] =>
  index
    .filter((post) => post.frontmatter.pin)
    .map(({ directory, href, frontmatter }) => ({
      title: frontmatter.title,
      banner: frontmatter.banner,
      description: frontmatter.description,
      date: frontmatter.date,
      authorName: frontmatter.authorName,
      authorAvatar: frontmatter.authorAvatar,
      pin: frontmatter.pin,
      directory: directory.slice(directory.lastIndexOf('/') + 1),
      link: href
    }))

export const getKunPosts = (): readonly HomeCarouselMetadata[] =>
  toKunCarouselPosts(loadKunPostIndex())
