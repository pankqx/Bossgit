// Cards for the Git gym: every quiz question from lessons you have studied,
// plus "which command does this?" cards from the cheat sheet once you reach
// the module that teaches them.
import { allLessons } from './index'
import { CHEATSHEET } from './cheatsheet'
import type { Question } from './parse'
import type { Progress } from '../store/progress'
import { shuffled } from '../store/review'

export type Card = Question & { kind: 'quiz' | 'command'; source: { title: string; to: string } }

// the module that teaches each cheat sheet group
const GROUP_MODULE: Record<string, string> = {
  'Set up': '02-setup', Start: '03-first-repo', Everyday: '03-first-repo', History: '04-history', Undo: '05-undo',
  Branches: '06-branches', Tags: '09-stash-tags', 'GitHub and remotes': '10-github-remotes', 'Inside Git': '19-internals',
}

const lessonCards: { lessonId: string; moduleId: string; cards: Card[] }[] = allLessons.map(l => ({
  lessonId: l.id,
  moduleId: l.moduleId,
  cards: l.blocks.flatMap(b => (b.type === 'quiz' ? b.questions : []))
    .filter(q => q.answer >= 0 && q.options.length > 1)
    .map(q => ({ ...q, kind: 'quiz' as const, source: { title: l.title, to: `/learn/${l.moduleId}/${l.slug}` } })),
}))

const allCommands = CHEATSHEET.flatMap(g => g.items.map(([cmd]) => ({ cmd, group: g.group })))

const commandCards: { moduleId: string; cards: Card[] }[] = CHEATSHEET.map(g => ({
  moduleId: GROUP_MODULE[g.group] ?? '03-first-repo',
  cards: g.items.map(([cmd, what]) => {
    const id = `cmd/${cmd}`
    // three wrong options: other commands, from the same group when possible
    const others = shuffled(allCommands.filter(c => c.cmd !== cmd), id)
      .sort((a, b) => Number(b.item.group === g.group) - Number(a.item.group === g.group))
      .slice(0, 3).map(o => o.item.cmd)
    const options = shuffled([cmd, ...others], id + '/order').map(o => o.item)
    return {
      id, kind: 'command' as const,
      q: `Which command does this? ${what}`,
      options: options.map(o => '`' + o + '`'),
      answer: options.indexOf(cmd),
      why: '`' + cmd + '`: ' + what,
      source: { title: 'Cheat sheet', to: '/cheatsheet' },
    }
  }),
}))

/** every card the learner can review now, in course order */
export function availableCards(p: Progress): Card[] {
  const studied = new Set(Object.keys(p.lessons).map(id => id.split('/')[0]))
  const out: Card[] = []
  for (const l of lessonCards) {
    if (p.lessons[l.lessonId] || l.cards.some(c => c.id in p.quizzes)) out.push(...l.cards)
  }
  for (const g of commandCards) if (studied.has(g.moduleId)) out.push(...g.cards)
  return out
}

export const cardCount = lessonCards.reduce((n, l) => n + l.cards.length, 0) + commandCards.reduce((n, g) => n + g.cards.length, 0)
