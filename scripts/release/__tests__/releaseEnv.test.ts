import fs from 'fs'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isReleaseId, kunReleaseLayoutFor, releaseDirOf } from '../layout'
import { diffReleaseEnv } from '../releaseEnv'
import { makeTempDir, removeTempDir } from './support/tempDir'
import type { ReleaseLayout } from '../layout'

const id = (value: string) => {
  if (!isReleaseId(value)) {
    throw new Error(`bad fixture id ${value}`)
  }
  return value
}

const OLD = id('20261101000000-aaaaaaa')
const LIVE = id('20261102000000-bbbbbbb')

let root: string
let layout: ReleaseLayout

const writeEnv = (releaseId: typeof OLD, content: string, name = '.env') => {
  const dir = releaseDirOf(layout, releaseId)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, name), content)
}

beforeEach(() => {
  root = makeTempDir('release-env')
  layout = kunReleaseLayoutFor(root)
})

afterEach(() => {
  removeTempDir(root)
})

describe('diffReleaseEnv', () => {
  it('lists the keys that changed, were added or were removed, sorted', () => {
    writeEnv(LIVE, 'SAME=1\nZ_ROTATED=new\nONLY_LIVE=x\n')
    writeEnv(OLD, 'SAME=1\nZ_ROTATED=old\nA_ONLY_OLD=\n')

    expect(diffReleaseEnv(layout, LIVE, OLD)).toEqual([
      'A_ONLY_OLD',
      'ONLY_LIVE',
      'Z_ROTATED'
    ])
  })

  it('compares parsed values, so quoting, order and comments do not count', () => {
    writeEnv(LIVE, 'A=1\nB=two\n')
    writeEnv(OLD, '# comment\nB = "two"\nA=1 # one\n')

    expect(diffReleaseEnv(layout, LIVE, OLD)).toEqual([])
  })

  it('ignores the two keys written by the assembly', () => {
    writeEnv(LIVE, `KUN_RELEASE_ID=${LIVE}\nKUN_RELEASE_SHA=bbbbbbb\n`)
    writeEnv(OLD, `KUN_RELEASE_ID=${OLD}\nKUN_RELEASE_SHA=aaaaaaa\n`)

    expect(diffReleaseEnv(layout, LIVE, OLD)).toEqual([])
  })

  it('lets .env.production override .env, as Next does in production', () => {
    writeEnv(LIVE, 'A=1\nB=1\n')
    writeEnv(OLD, 'A=1\nB=2\n')
    writeEnv(OLD, 'A=3\nB=1\n', '.env.production')

    expect(diffReleaseEnv(layout, LIVE, OLD)).toEqual(['A'])
  })

  it('throws when a release has no .env instead of reporting no difference', () => {
    writeEnv(LIVE, 'A=1\n')
    fs.mkdirSync(releaseDirOf(layout, OLD), { recursive: true })

    expect(() => diffReleaseEnv(layout, LIVE, OLD)).toThrow('ENOENT')
  })

  it('throws when .env.production is there but unreadable', () => {
    writeEnv(LIVE, 'A=1\n')
    writeEnv(OLD, 'A=1\n')
    fs.mkdirSync(path.join(releaseDirOf(layout, OLD), '.env.production'))

    expect(() => diffReleaseEnv(layout, LIVE, OLD)).toThrow('EISDIR')
  })
})
