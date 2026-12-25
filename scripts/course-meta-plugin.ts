// Vite plugin: `virtual:course-meta` is a small summary of the course
// (module and lesson titles, counts, problem list) built from the Markdown
// files at build time. Pages that only list the course import this instead of
// every lesson, so the home page and course map load fast.
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { frontmatter } from '../src/content/parse'

const ID = 'virtual:course-meta'
const RESOLVED = '\0' + ID

export function buildCourseMeta(root: string) {
  const files: string[] = []
  const read = (p: string) => { files.push(p); return readFileSync(p, 'utf8') }
  const countMissions = (body: string) => (body.match(/^```mission[^\n]*\n/gm) ?? []).length
  const contentDir = join(root, 'content')
  const modules = readdirSync(contentDir).filter(d => existsSync(join(contentDir, d, 'module.md'))).sort().map(id => {
    const { data, body } = frontmatter(read(join(contentDir, id, 'module.md')))
    const plannedMatch = body.match(/##\s*Planned lessons\s*\n([\s\S]*?)(\n##|$)/i)
    const planned = plannedMatch ? plannedMatch[1].split('\n').map(l => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean) : []
    const lessons = readdirSync(join(contentDir, id)).filter(f => /^\d+.*\.md$/.test(f)).sort().map(f => {
      const slug = f.replace(/\.md$/, '')
      const fm = frontmatter(read(join(contentDir, id, f)))
      return { id: `${id}/${slug}`, slug, moduleId: id, title: fm.data.title ?? slug, minutes: Number(fm.data.minutes ?? 8), missions: countMissions(fm.body) }
    })
    return { id, number: id.slice(0, 2), title: data.title ?? id, tagline: data.tagline ?? '', track: data.track ?? 'Other', boss: data.boss ?? '', lessons, planned }
  })
  const problemDir = join(root, 'problems')
  const problems = existsSync(problemDir) ? readdirSync(problemDir).filter(f => f.endsWith('.md')).sort().map(f => {
    const slug = f.replace(/\.md$/, '')
    const { data } = frontmatter(read(join(problemDir, f)))
    return { slug, number: Number(slug.match(/^\d+/)?.[0] ?? 0), title: data.title ?? slug, difficulty: data.difficulty ?? 'Easy' }
  }) : []
  return { meta: { modules, problems }, files }
}

export default function courseMeta(): Plugin {
  let root = process.cwd()
  return {
    name: 'bossgit-course-meta',
    configResolved(c) { root = c.root },
    resolveId(id) { return id === ID ? RESOLVED : undefined },
    load(id) {
      if (id !== RESOLVED) return
      const { meta, files } = buildCourseMeta(root)
      files.forEach(f => this.addWatchFile(f))
      return `export default ${JSON.stringify(meta)}`
    },
    handleHotUpdate({ file, server }) {
      if (/[\\/](content|problems)[\\/].*\.md$/.test(file)) {
        const mod = server.moduleGraph.getModuleById(RESOLVED)
        if (mod) server.moduleGraph.invalidateModule(mod)
      }
    },
  }
}
