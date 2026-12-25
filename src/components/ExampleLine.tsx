// One plain line on public pages, sign-up and every money screen until a licence is in place.
import { EXAMPLE_LINE, LICENSED } from '../lib/app'

export const ExampleLine = () => (LICENSED ? null : <p className="ex-line" role="note">{EXAMPLE_LINE}</p>)
