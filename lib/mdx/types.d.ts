import type { KunIsoDate } from '~/types/date'
import type { KunPostFrontmatter } from './postIndex'

export interface KunPostMetadata {
  title: string
  banner: string
  date: KunIsoDate
  description: string
  textCount: number
  slug: string
  path: string
}

export interface KunTreeNode {
  name: string
  label: string
  path: string
  date: KunIsoDate | ''
  children?: KunTreeNode[]
  type: 'file' | 'directory'
}

export interface KunBlog {
  slug: string
  content: string
  frontmatter: KunPostFrontmatter
}

export interface TOCItem {
  id: string
  text: string
  level: number
}
