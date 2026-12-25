// The lesson Markdown parser (src/content/parse.ts): frontmatter, the special
// fenced blocks, quizzes and missions.
import { describe, it, expect } from 'vitest'
import { frontmatter, parseBlocks, type Block } from '../../src/content/parse'

const fence = '```'

describe('frontmatter', () => {
  it('reads key: value pairs and returns the rest as the body', () => {
    const { data, body } = frontmatter(`---\ntitle: First repo\nminutes: 10\nsetup: git init -q project && cd project\n---\n# Hello\n`)
    expect(data).toEqual({ title: 'First repo', minutes: '10', setup: 'git init -q project && cd project' })
    expect(body).toBe('# Hello\n')
  })

  it('strips surrounding quotes', () => {
    expect(frontmatter(`---\ntitle: "Quoted: yes"\nother: 'single'\n---\n`).data).toEqual({ title: 'Quoted: yes', other: 'single' })
  })

  it('accepts Windows line endings', () => {
    const { data, body } = frontmatter('---\r\ntitle: CRLF\r\n---\r\nBody')
    expect(data.title).toBe('CRLF')
    expect(body).toBe('Body')
  })

  it('keeps hyphenated keys and ignores lines that are not key: value', () => {
    expect(frontmatter(`---\nboss-level: yes\njust text\n---\n`).data).toEqual({ 'boss-level': 'yes' })
  })

  it('returns the whole text when there is no frontmatter', () => {
    const src = '# No frontmatter\n---\nnot: data\n'
    expect(frontmatter(src)).toEqual({ data: {}, body: src })
  })
})

describe('parseBlocks', () => {
  it('splits Markdown around the special blocks, in order', () => {
    const body = [
      '# Title', 'Intro text.', '',
      `${fence}try`, 'git status', '', '  git log --oneline  ', fence,
      'Between.',
      `${fence}tip`, 'Use **tab**.', fence,
      `${fence}flow`, 'flowchart LR', '  A --> B', fence,
      `${fence}solution`, 'git add .', fence,
      'The end.',
    ].join('\n')
    const blocks = parseBlocks(body, 'm/l')
    expect(blocks.map(b => b.type)).toEqual(['md', 'try', 'md', 'box', 'flow', 'solution', 'md'])
    expect(blocks[1]).toEqual({ type: 'try', commands: ['git status', 'git log --oneline'] })
    expect(blocks[3]).toEqual({ type: 'box', kind: 'tip', text: 'Use **tab**.\n' })
    expect(blocks[4]).toEqual({ type: 'flow', code: 'flowchart LR\n  A --> B\n' })
    expect(blocks[5]).toEqual({ type: 'solution', text: 'git add .\n' })
    expect((blocks[6] as any).text.trim()).toBe('The end.')
  })

  it('knows every box kind', () => {
    for (const kind of ['fact', 'tip', 'warn', 'story']) {
      const [b] = parseBlocks(`${fence}${kind}\nText\n${fence}\n`, 'x')
      expect(b).toEqual({ type: 'box', kind, text: 'Text\n' })
    }
  })

  it('leaves ordinary code fences in the Markdown', () => {
    const body = `Before\n${fence}bash\ngit status\n${fence}\nAfter\n`
    const blocks = parseBlocks(body, 'x')
    expect(blocks).toEqual([{ type: 'md', text: body }])
  })

  it('drops Markdown that is only whitespace', () => {
    const blocks = parseBlocks(`${fence}try\nls\n${fence}\n\n   \n`, 'x')
    expect(blocks).toEqual([{ type: 'try', commands: ['ls'] }])
  })

  it('allows trailing spaces after the closing fence', () => {
    const blocks = parseBlocks(`${fence}try\nls\n${fence}   \n`, 'x')
    expect(blocks).toEqual([{ type: 'try', commands: ['ls'] }])
  })
})

describe('quiz blocks', () => {
  const quiz = (inner: string, id = 'mod/lesson') => (parseBlocks(`${fence}quiz\n${inner}\n${fence}\n`, id)[0] as Extract<Block, { type: 'quiz' }>).questions

  it('reads questions, options, the [x] answer and why', () => {
    const qs = quiz([
      'q: What does git add do?',
      '- Deletes a file',
      '- [x] Stages a change',
      '- Pushes to GitHub',
      'why: It puts the change in the staging area.',
      '',
      'q: Second?',
      '- [X] Yes',
      '- No',
      'why: Because.',
    ].join('\n'))
    expect(qs).toEqual([
      { id: 'mod/lesson/q1-1', q: 'What does git add do?', options: ['Deletes a file', 'Stages a change', 'Pushes to GitHub'], answer: 1, why: 'It puts the change in the staging area.' },
      { id: 'mod/lesson/q1-2', q: 'Second?', options: ['Yes', 'No'], answer: 0, why: 'Because.' },
    ])
  })

  it('joins a why that runs over several lines', () => {
    const [q] = quiz('q: Q?\n- [x] A\nwhy: First line\nsecond line\n  third line')
    expect(q.why).toBe('First line second line third line')
  })

  it('marks a question with no [x] option as answer -1', () => {
    expect(quiz('q: Q?\n- A\n- B')[0].answer).toBe(-1)
  })

  it('numbers quizzes in a lesson separately', () => {
    const blocks = parseBlocks(`${fence}quiz\nq: One?\n- [x] a\n${fence}\ntext\n${fence}quiz\nq: Two?\n- [x] b\n${fence}\n`, 'm/l')
    const ids = blocks.filter(b => b.type === 'quiz').map(b => (b as any).questions[0].id)
    expect(ids).toEqual(['m/l/q1-1', 'm/l/q2-1'])
  })

  it('ignores lines before the first question', () => {
    expect(quiz('- stray option\nq: Real?\n- [x] yes').length).toBe(1)
  })
})

describe('mission blocks', () => {
  const mission = (inner: string, id = 'mod/lesson') => (parseBlocks(`${fence}mission\n${inner}\n${fence}\n`, id)[0] as Extract<Block, { type: 'mission' }>).mission

  it('reads every field', () => {
    const m = mission([
      'title: Save your work',
      'goal: Make your first commit.',
      'setup: git init -q project',
      'setup: cd project',
      'check: repo',
      'check: commits 1',
      'hint: Use git add first.',
      'hint: Then git commit -m.',
      'boss: yes',
    ].join('\n'))
    expect(m).toEqual({
      id: 'mod/lesson/m1', title: 'Save your work', goal: 'Make your first commit.',
      setup: ['git init -q project', 'cd project'], checks: ['repo', 'commits 1'],
      hints: ['Use git add first.', 'Then git commit -m.'], boss: true,
    })
  })

  it('has sensible defaults', () => {
    expect(mission('goal: Just a goal')).toEqual({ id: 'mod/lesson/m1', title: 'Mission', goal: 'Just a goal', setup: [], checks: [], hints: [], boss: false })
  })

  it('boss is true only for true or yes', () => {
    expect(mission('boss: true').boss).toBe(true)
    expect(mission('boss: no').boss).toBe(false)
  })

  it('continues the goal on plain lines', () => {
    expect(mission('goal: First part\nsecond part\n\nthird part').goal).toBe('First part second part third part')
  })

  it('keeps hidden solve: lines out of the mission the learner sees', () => {
    const m = mission('goal: G\nsolve: git add .\nsolve: git commit -m "x"\ncheck: commits 1')
    expect(m.goal).toBe('G')
    expect(m.checks).toEqual(['commits 1'])
    expect(JSON.stringify(m)).not.toContain('git add .')
  })

  it('numbers missions in a lesson in order', () => {
    const blocks = parseBlocks(`${fence}mission\ngoal: a\n${fence}\n${fence}mission\ngoal: b\n${fence}\n`, 'm/l')
    expect(blocks.map(b => (b as any).mission.id)).toEqual(['m/l/m1', 'm/l/m2'])
  })

  it('keeps check lines exactly, including => in run checks', () => {
    expect(mission('check: run git log --oneline => First').checks).toEqual(['run git log --oneline => First'])
  })

  // Known limitation (src/content/parse.ts is outside the engine): a goal line
  // that starts with "Word:" is read as an unknown key and dropped.
  it('drops a goal continuation line that looks like "Word: text" (documented limitation)', () => {
    expect(mission('goal: Do this.\nNote: then that.').goal).toBe('Do this.')
  })
})
