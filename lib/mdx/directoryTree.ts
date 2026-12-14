import { docDirectoryLabelMap } from '~/constants/doc'
import { loadKunPostIndex } from './postIndex'
import type { KunIsoDate } from '~/types/date'
import type { KunPostEntry } from './postIndex'
import type { KunTreeNode } from './types'

// 侧栏树是索引按目录分组的结果。索引已按「日期新的在前」排好, 目录与文章都按第一次出现的先后
// 排: 目录排在它最新那篇文章的位置上, 目录的日期就是它最新一篇的日期
export const buildKunDocTree = (
  index: readonly KunPostEntry[]
): KunTreeNode => {
  const rootChildren: KunTreeNode[] = []
  // 目录路径 → 它的 children ('' 是根)
  const childrenOf = new Map<string, KunTreeNode[]>([['', rootChildren]])

  const childrenOfDirectory = (directory: string, date: KunIsoDate) => {
    const known = childrenOf.get(directory)
    if (known) {
      return known
    }

    const cut = directory.lastIndexOf('/')
    const name = directory.slice(cut + 1)
    const children: KunTreeNode[] = []
    childrenOf.set(directory, children)
    childrenOfDirectory(directory.slice(0, Math.max(cut, 0)), date).push({
      name,
      label: docDirectoryLabelMap[name],
      date,
      path: directory,
      children,
      type: 'directory'
    })
    return children
  }

  for (const { slug, directory, frontmatter } of index) {
    childrenOfDirectory(directory, frontmatter.date).push({
      name: slug.slice(slug.lastIndexOf('/') + 1),
      label: frontmatter.title,
      date: frontmatter.date,
      path: slug,
      type: 'file'
    })
  }

  return {
    name: 'doc',
    label: docDirectoryLabelMap['doc'],
    date: index[0]?.frontmatter.date ?? '',
    path: '',
    children: rootChildren,
    type: 'directory'
  }
}

export const getDirectoryTree = (): KunTreeNode =>
  buildKunDocTree(loadKunPostIndex())
