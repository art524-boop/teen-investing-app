// What a lesson is made of, and loading one course at a time.
/** What a working model can do to the step around it. */
export interface Ctx {
  /** Let the learner go on. */
  open(): void
  /** Change the words on the button. */
  label(t: string): void
  /** Runs when the button is pressed; true: stay on this step (the answer is being shown). */
  onNext(): boolean
  redraw(): void
}
export interface Choice { o: string[]; a: number; why: string | string[]; src?: string }
export interface Tap {
  spot?: [text: string, problem: boolean | 0 | 1, why: string][]
  sort?: [text: string, bin: number, why: string][]; bins?: string[]
  order?: [text: string, why: string][]
  end: string
}
export interface Notes { mins: number; points: string[]; words: [string, string][]; worked: string[]; traps: [string, string][] }
export interface LessonStep {
  k?: string; h?: string; note?: string; body?: string; next?: string
  pic?: string; plot?: string; cls?: string; figs?: string; table?: string[][]; bars?: [string, number][]
  gate?: number; run?: (c: Ctx) => void; tap?: Tap; choice?: Choice
  notes?: Notes; src?: string; end?: string
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Story = Record<string, any>
export interface SceneOption { t: string; say: string; f: (s: Story) => void; ok?: (s: Story) => boolean }
export interface Scene { when: string; h?: string; t?: (s: Story) => string; from?: string; msgs?: (s: Story) => string[]; o: SceneOption[]; pay?: number; after?: number; variant?: (s: Story) => Partial<Scene> }
export interface LessonDef {
  title: string; mins: number
  steps?: LessonStep[]
  intro?: string; start?: Story; scenes?: Scene[]; meters?: (s: Story) => [string, string][]; bar?: (s: Story) => [number, number, string]
  end?: (s: Story) => { h: string; t: string; why: string }
  brief?: string; file?: { t: string; b: string }[]; close?: string; talk?: string
}
interface CourseFile { default: Record<string, LessonDef>; PIC: Record<string, string> }
const files = import.meta.glob<CourseFile>('./course*.js')
export async function loadLesson(course: number, key: string): Promise<{ def: LessonDef; pics: Record<string, string> }> {
  const m = await files[`./course${course}.js`]()
  return { def: m.default[key], pics: m.PIC }
}
