// Kept free of imports so the unit tests can load it directly.
interface TopicLike { id: string | number; sort_order: number }
interface ModuleLike { id: string; topic_id: string | number; sort_order: number }

/** The first lesson in learning order (for replaying the tour once every lesson is passed). */
export function firstModule<M extends ModuleLike>(topics: TopicLike[], modules: M[]): M | undefined {
  const order = (m: M) => topics.find((t) => t.id === m.topic_id)?.sort_order ?? 99
  return [...modules].sort((a, b) => order(a) - order(b) || a.sort_order - b.sort_order)[0]
}
