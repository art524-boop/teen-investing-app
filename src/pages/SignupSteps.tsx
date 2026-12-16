// Stage 12 Part B: the named steps under a Flow's progress bar (parent sign-up, teen join).
// Flow draws the bar ("Step 2 of 3"); this adds what each step is called.
import './signup.css'

/** "You › Your family › Secure your account", with the current step marked for screen readers too. */
export function StepNames({ names, step }: { names: string[]; step: number }) {
  return (
    <ol className="su-steps" aria-label={`Step ${step} of ${names.length}: ${names[step - 1]}`}>
      {names.map((n, i) => {
        const k = i + 1
        return (
          <li key={n} className={k < step ? 'done' : k === step ? 'on' : undefined} aria-current={k === step ? 'step' : undefined}>
            {k < step && <span className="su-tick" aria-hidden="true">✓</span>}
            {n}
            {k < step && <span className="sr-only"> (done)</span>}
          </li>
        )
      })}
    </ol>
  )
}
