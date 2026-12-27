// The lessons, topic by topic: a topic opens by passing the one before, and nothing that was open ever closes.
// Run: npm run test:unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { COURSES, OLD_LESSON, STEPS, TIPS, isScenario, learning, lessonTitle, openLesson, outOf, stepById } from '../../src/courses/index.ts'

const steps = (n, kind) => STEPS.filter((s) => s.course === n && (!kind || s.kind === kind)).map((s) => s.id)
const counted = (n) => steps(n).filter((id) => !isScenario(id))

test('six courses of eight steps, every id used once', () => {
  assert.equal(COURSES.length, 6)
  for (const c of COURSES) assert.equal(steps(c.n).length, 8, c.title)
  assert.equal(new Set(STEPS.map((s) => s.id)).size, 48)
  for (const t of TIPS) assert.ok(stepById(t.lesson) || t.lesson in OLD_LESSON, t.lesson)
})

test('a new teen starts at the first lesson, with only course 1 open', () => {
  const l = learning([])
  assert.deepEqual(l.courses.map((c) => c.open), [true, false, false, false, false, false])
  assert.equal(l.next.id, steps(1)[0])
})

test('passing every lesson and the case opens the next course; scenarios are not needed', () => {
  const most = counted(1).slice(0, -1)
  assert.equal(learning(most).courses[1].open, false)
  const l = learning(counted(1))
  assert.equal(l.courses[0].done, true)
  assert.equal(l.courses[1].open, true)
  assert.equal(l.courses[2].open, false)
  assert.equal(l.next.id, steps(2)[0])
})

test('a teen can finish all six without any investment', () => {
  const passed = []
  for (let n = 1; n <= 6; n++) { assert.equal(learning(passed, 0).courses[n - 1].open, true, `course ${n}`); passed.push(...counted(n)) }
  const l = learning(passed, 0)
  assert.ok(l.courses.every((c) => c.done))
  assert.equal(l.next, undefined)
})

test('what a milestone opened before stays open, and older lessons still count', () => {
  assert.deepEqual(learning([], 2).courses.map((c) => c.open), [true, true, true, false, false, false])
  const l = learning(COURSES[0].old)
  assert.equal(l.courses[0].done, true)
  assert.equal(l.courses[1].open, true)
})

test('a link to a lesson is only offered once the lesson can be opened, also under its old name', () => {
  assert.equal(openLesson(learning([]), steps(1)[4]).id, steps(1)[4])
  assert.equal(openLesson(learning([]), steps(2)[0]), undefined)
  assert.equal(openLesson(learning(counted(1)), steps(2)[0]).id, steps(2)[0])
  assert.equal(openLesson(learning([]), COURSES[0].old[0]).course, 1)
  assert.equal(openLesson(learning([]), null), undefined)
})

test('the next step follows the last one passed, and goes back for a skipped lesson, never a skipped scenario', () => {
  const [a, b, c] = steps(1)
  assert.equal(learning([a]).next.id, b)
  assert.equal(learning([a, c]).next.id, steps(1)[3])
  const l = learning(counted(1).filter((id) => id !== a))
  assert.equal(l.next.id, a)
})

test('old lesson names and ids still read well', () => {
  assert.equal(lessonTitle(null), 'Lesson')
  for (const id of Object.keys(OLD_LESSON)) { assert.ok(stepById(id), id); assert.notEqual(lessonTitle(id), 'Lesson') }
  assert.equal(outOf(steps(1, 'lesson')[0]), 10)
  assert.equal(outOf(steps(1, 'case')[0]), 6)
})

// Learning is open-ended (27 Dec 2026): the lessons never count themselves or name a course by its number.
test('nothing a teen reads in a lesson names a course number', () => {
  const dir = new URL('../../src/courses/', import.meta.url)
  for (const f of readdirSync(dir).filter((x) => /\.(js|ts)$/.test(x))) {
    const text = readFileSync(new URL(f, dir), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\/\*)/.test(l)).join('\n')
    assert.doesNotMatch(text, /\b[Cc]ourse [1-6]\b/, f)
  }
})
