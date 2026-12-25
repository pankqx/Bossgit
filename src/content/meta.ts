// A light summary of the course (titles and counts only), made at build time
// by scripts/course-meta-plugin.ts. Use it on pages that list the course;
// use ./index when you need the lesson text itself.
import meta from 'virtual:course-meta'

export type LessonMeta = { id: string; slug: string; moduleId: string; title: string; minutes: number; missions: number }
export type ModuleMeta = { id: string; number: string; title: string; tagline: string; track: string; boss: string; lessons: LessonMeta[]; planned: string[] }
export type ProblemMeta = { slug: string; number: number; title: string; difficulty: 'Easy' | 'Medium' | 'Hard' }

export const modules: ModuleMeta[] = meta.modules
export const problemList: ProblemMeta[] = meta.problems
export const allLessons = modules.flatMap(m => m.lessons)
export const missionCount = allLessons.reduce((n, l) => n + l.missions, 0)
export const totalMinutes = allLessons.reduce((n, l) => n + l.minutes, 0)

export const tracks: { name: string; modules: ModuleMeta[] }[] = []
for (const m of modules) {
  let t = tracks.find(x => x.name === m.track)
  if (!t) tracks.push((t = { name: m.track, modules: [] }))
  t.modules.push(m)
}

export const DIFF_TONE: Record<ProblemMeta['difficulty'], string> = { Easy: 'var(--moss)', Medium: 'var(--ochre)', Hard: 'var(--signal)' }
