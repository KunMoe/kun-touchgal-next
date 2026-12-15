import fs from 'fs'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { removeStaleNextTypegen } from '../staleNextTypes'
import { makeTempDir, removeTempDir } from './support/tempDir'

let root: string
let repoDir: string

const write = (relative: string) => {
  const target = path.join(repoDir, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, '// fixture')
}

beforeEach(() => {
  root = makeTempDir('stale-next-types')
  repoDir = path.join(root, 'kun-touchgal-next')
})

afterEach(() => {
  removeTempDir(root)
})

describe('removeStaleNextTypegen', () => {
  it('removes .next/types and .next/dev/types but keeps runtime and cache files', () => {
    write('.next/types/validator.ts')
    write('.next/dev/types/routes.d.ts')
    write('.next/dev/cache/keep')
    write('.next/standalone/server.js')
    write('.next/cache/keep')

    removeStaleNextTypegen(repoDir)

    expect(fs.existsSync(path.join(repoDir, '.next/types'))).toBe(false)
    expect(fs.existsSync(path.join(repoDir, '.next/dev/types'))).toBe(false)
    expect(fs.existsSync(path.join(repoDir, '.next/dev/cache/keep'))).toBe(true)
    expect(
      fs.existsSync(path.join(repoDir, '.next/standalone/server.js'))
    ).toBe(true)
    expect(fs.existsSync(path.join(repoDir, '.next/cache/keep'))).toBe(true)
  })

  it('does nothing when .next does not exist', () => {
    expect(() => removeStaleNextTypegen(repoDir)).not.toThrow()
  })
})
