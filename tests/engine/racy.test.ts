// "Racy git": a change of the same size, made in the same second as the last
// `git add`, must still be seen. Setup lines and fast runners do exactly this
// (a CI run once missed port=3000 -> port=8080). Here the clock stands still.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Volume, createFsFromVolume } from 'memfs'
import { Shell } from '../../src/engine/shell'

afterEach(() => vi.useRealTimers())

describe('same-size changes in the same second', () => {
  it('status, commit -a and add all see the change', async () => {
    // the clock stands still: every file gets the same modified time
    vi.useFakeTimers({ toFake: ['Date'] })
    const sh = new Shell(createFsFromVolume(new Volume()) as any)
    const run = async (c: string) => (await sh.run(c)).replace(/\x1b\[[0-9;]*m/g, '')
    await sh.boot(); await sh.run('bossgit identity')
    await sh.script(['mkdir api && cd api && git init -q && echo "port=3000" > config.txt && git add . && git commit -q -m "Config"'])
    await sh.run('echo "port=8080" > config.txt')
    expect(await run('git status --short')).toContain('M config.txt')
    expect(await run('git commit -q -a -m "Port"')).not.toContain('nothing to commit')
    expect(await run('git show HEAD:config.txt')).toContain('port=8080')
    await sh.run('echo "port=9090" > config.txt')
    await sh.run('git add config.txt')
    expect(await run('git diff --cached --stat')).toContain('config.txt')
  })
})
