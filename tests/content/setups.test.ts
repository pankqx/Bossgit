// Every lesson's lab setup must run cleanly in the engine. A lesson whose setup
// fails opens on an empty lab, which is what 55 lessons did before this test.
import { describe, expect, it } from 'vitest'
import { Volume, createFsFromVolume } from 'memfs'
import { allLessons } from '../../src/content'
import { frontmatter } from '../../src/content/parse'
import { Shell, stripAnsi } from '../../src/engine/shell'

describe('lesson setups', () => {
  it('keeps a value that ends with a quoted word, and unwraps a fully quoted value', () => {
    expect(frontmatter('---\nsetup: git commit -m "One"\n---\n').data.setup).toBe('git commit -m "One"')
    expect(frontmatter('---\ntitle: "Config levels: a, b"\n---\n').data.title).toBe('Config levels: a, b')
  })

  const withSetup = allLessons.filter(l => l.setup.length)
  it('there are lessons with setups', () => { expect(withSetup.length).toBeGreaterThan(50) })
  for (const l of withSetup) {
    it(l.id, async () => {
      const sh = new Shell(createFsFromVolume(new Volume()) as any)
      await sh.boot(); await sh.run('bossgit identity')
      const errors: string[] = []
      for (const line of l.setup) {
        const out = stripAnsi(await sh.run(line))
        if (/^(fatal|error|bossgit:)/m.test(out)) errors.push(`${line}\n${out}`)
      }
      expect(errors).toEqual([])
    })
  }
})
