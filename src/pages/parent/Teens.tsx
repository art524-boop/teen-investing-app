import { useCallback, useEffect, useLayoutEffect, useState, type FormEvent } from 'react'
import { Link } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { currentTopic, useFamily } from '../../lib/familyData'
import { Avatar, Field, PinInput, Sheet, Spinner } from '../../components/ui'
import { InviteCard, type Invite } from './InviteCard'
import { supabase } from '../../lib/supabase'
import { callFn, errorText, fmtTime } from '../../lib/api'
import { weakPin } from '../../lib/avatars'
import { asksDetails, useAccount } from '../../lib/account'

interface Teen {
  id: string
  nickname: string
  age_band: number
  avatar: string
  username: string | null
  locked_until: string | null
  login_rests_until: string | null
}

interface Row extends Teen {
  invite: Invite | null
}

/** Teens: each teen's sign-in status, Reset PIN and New invite code, and Add a teen. */
export default function Teens() {
  const fam = useFamily()
  const { acct } = useAccount()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [familyName, setFamilyName] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [resetFor, setResetFor] = useState<Row | null>(null)
  const [inviteFor, setInviteFor] = useState<{ nickname: string; invite: Invite } | null>(null)
  const [busyId, setBusyId] = useState('')
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState('')

  const load = useCallback(async () => {
    setError('')
    const nowIso = new Date().toISOString()
    const [p, f, t, i] = await Promise.all([
      supabase.from('parents').select('display_name').maybeSingle(),
      supabase.from('families').select('name').maybeSingle(),
      supabase.from('teens').select('id, nickname, age_band, avatar, username, locked_until, login_rests_until').order('created_at'),
      supabase.from('invites').select('code, teen_id, expires_at').is('used_at', null).gt('expires_at', nowIso).order('created_at', { ascending: false }),
    ])
    const err = p.error ?? f.error ?? t.error ?? i.error
    if (err) {
      setError(errorText(err))
    } else {
      setFamilyName(f.data?.name ?? '')
      const invites = (i.data ?? []) as (Invite & { teen_id: string })[]
      setRows(((t.data ?? []) as Teen[]).map((teen) => ({
        ...teen,
        invite: invites.find((inv) => inv.teen_id === teen.id) ?? null,
      })))
    }
    setLoading(false)
  }, [])

  // Reload whenever the live teen data changes: a teen added, joining (username), locked or unlocked.
  const teensKey = fam.teens.map((t) => `${t.id}:${t.username}:${t.locked_until}:${t.login_rests_until}`).join('|')
  useEffect(() => { load() }, [load, teensKey])

  const pendingFor = (teenId: string) =>
    fam.submissions.filter((x) => x.teen_id === teenId && x.decision === 'pending').length
    + fam.shoutouts.filter((x) => x.teen_id === teenId && x.status === 'pending').length
    + fam.ideas.filter((x) => x.teen_id === teenId && x.status === 'pending').length

  const newInvite = async (row: Row) => {
    setBusyId(row.id)
    setNotice('')
    try {
      const r = await callFn<{ invite: Invite }>('new-invite', { teen_id: row.id })
      setInviteFor({ nickname: row.nickname, invite: r.invite })
      await load()
    } catch (e) {
      setNotice(errorText(e))
    } finally {
      setBusyId('')
    }
  }

  const setAge = async (row: Row, age: number) => {
    setBusyId(row.id); setNotice('')
    const { error: e } = await supabase.rpc('set_teen_age', { p_teen: row.id, p_age: age })
    if (e) setNotice(errorText(e))
    else await Promise.all([load(), fam.reload()])
    setBusyId('')
  }

  const unlock = async (row: Row) => {
    setBusyId(row.id)
    setNotice('')
    const { error: e } = await supabase.rpc('unlock_teen', { p_teen: row.id })
    if (e) setNotice(errorText(e))
    else await load()
    setBusyId('')
  }

  return (
    <Layout side="parent" title="Your teens">
      <p><Link className="backlink" to="/parent/family">Family settings</Link></p>
      <p><Link className="backlink" to="/parent/account">Account</Link></p>
      <h1>Your teens</h1>
      <p className="lead" style={{ marginTop: 0 }}>{familyName}: sign-in status, PIN resets and invite codes.</p>

      {loading && <Spinner />}
      {error && <p className="err" role="alert">{error}</p>}
      {notice && <p className="err" role="alert">{notice}</p>}

      {!loading && !error && (
        <>

          {rows.length === 0 && (
            <div className="card">
              <p style={{ marginTop: 0 }}>Add your teen to get an invite code for their phone.</p>
            </div>
          )}
          {rows.map((row) => {
            const until = [row.locked_until, row.login_rests_until].filter(Boolean).sort().pop()
            const locked = until && until > new Date().toISOString()
            return (
              <div className="card" key={row.id}>
                <div className="teen-row">
                  <Avatar avatar={row.avatar} size={48} />
                  <div style={{ flex: 1 }}>
                    <h3>{row.nickname}</h3>
                    {acct && !asksDetails(acct) && !fam.isDemo
                      ? <label className="agepick"><span className="lbl">Age</span> <select id={`age-${row.id}`} value={row.age_band} disabled={busyId === row.id} onChange={(e) => void setAge(row, Number(e.target.value))}>{[13, 14, 15, 16, 17].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
                      : <div className="lbl">Age {row.age_band}</div>}
                  </div>
                  {row.username
                    ? <span className={`chip ${locked ? 'no' : 'ok'}`}>{locked ? 'Resting' : 'Joined'}</span>
                    : <span className="chip wait">Not joined yet</span>}
                </div>
                {row.username && (
                  <div className="row" style={{ marginTop: 10 }}>
                    <span><span className="big" style={{ fontSize: 26 }}>{fam.balances[row.id] ?? 0}</span> <span className="lbl">credits</span></span>
                    {pendingFor(row.id) > 0
                      ? <Link className="chip wait" to="/parent/tasks?s=approve">{pendingFor(row.id)} waiting for you</Link>
                      : <span className="lbl">Nothing waiting</span>}
                  </div>
                )}
                {row.username && (() => {
                  const ft = fam.teens.find((x) => x.id === row.id)
                  const passedN = fam.progress.filter((x) => x.teen_id === row.id && x.passed_at).length
                  const cur = ft ? currentTopic(ft, fam.topics, fam.modules, fam.progress) : undefined
                  return (
                    <p className="fine" style={{ marginTop: 6 }}>
                      Learning: {passedN} of {fam.modules.length} modules passed{cur ? ` · current topic: ${cur.title}` : ''}
                    </p>
                  )
                })()}
                {locked && (
                  <div className="warn">
                    <p style={{ marginTop: 0 }}>{row.nickname}'s login is resting until {fmtTime(until)} after 5 wrong PINs. If that wasn't {row.nickname}, reset the PIN.</p>
                    <button type="button" className="btn sm" disabled={busyId === row.id} onClick={() => unlock(row)}>Unlock now</button>
                  </div>
                )}
                {!row.username && row.invite && (
                  <p className="fine">Invite code <b style={{ letterSpacing: '.1em' }}>{row.invite.code}</b> is waiting to be used.</p>
                )}
                {!row.username && !row.invite && (
                  <p className="fine">Their invite code has expired. Make a new one.</p>
                )}
                {row.username && (
                  <div className="uname" id={`uname-${row.id}`}>
                    <span className="lbl">Username</span>
                    <b className="uname-v">{row.username}</b>
                    <button type="button" className="btn sm" onClick={() => { void navigator.clipboard?.writeText(row.username!).then(() => setNotice(''), () => {}); setCopied(row.id) }}
                      >{copied === row.id ? 'Copied' : 'Copy'}<span className="sr-only"> {row.nickname}'s username</span></button>
                    <span className="fine uname-tip">{row.nickname} logs in with this and their PIN.</span>
                  </div>
                )}
                <div className="two">
                  <button type="button" className="btn sm" disabled={!row.username} onClick={() => setResetFor(row)}
                    aria-describedby={!row.username ? `nr-${row.id}` : undefined}>
                    Reset PIN
                  </button>
                  <button type="button" className="btn sm" disabled={busyId === row.id} onClick={() => newInvite(row)}>
                    {busyId === row.id ? 'Making…' : 'New invite code'}
                  </button>
                </div>
                <Link className="btn sm wide" to="/parent/family" style={{ marginTop: 8 }}>Tasks for {row.nickname}</Link>
                <Link className="btn sm wide" to="/parent/invest" style={{ marginTop: 8 }}>Invest for {row.nickname}</Link>
                {!fam.isDemo && <Link className="btn sm wide" to={`/parent/account/close?teen=${row.id}`} style={{ marginTop: 8 }}>Close {row.nickname}’s account</Link>}
                {!row.username && <span className="sr-only" id={`nr-${row.id}`}>Available after {row.nickname} joins</span>}
              </div>
            )
          })}
          <Link className="btn pri wide" to="/parent/add-teen">Add a teen</Link>
        </>
      )}

      <ResetPinSheet row={resetFor} onClose={() => setResetFor(null)} onDone={load} />
      <Sheet open={Boolean(inviteFor)} onClose={() => setInviteFor(null)} title="New invite code">
        {inviteFor && (
          <>
            <InviteCard nickname={inviteFor.nickname} invite={inviteFor.invite} />
            <p className="fine">Any older code for {inviteFor.nickname} no longer works. Joining with this code lets them choose a username and PIN again.</p>
            <button type="button" className="btn wide" onClick={() => setInviteFor(null)}>Close</button>
          </>
        )}
      </Sheet>
    </Layout>
  )
}

function ResetPinSheet({ row, onClose, onDone }: { row: Row | null; onClose: () => void; onDone: () => void }) {
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  useLayoutEffect(() => {
    setPin(''); setPin2(''); setError(''); setDone(false)
  }, [row])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!row) return
    setError('')
    if (pin.length !== 6) return setError('The PIN must be 6 digits.')
    if (weakPin(pin)) return setError('That PIN is too easy to guess. Try a less obvious one.')
    if (pin !== pin2) return setError('The two PINs don’t match.')
    setBusy(true)
    try {
      await callFn('reset-teen-pin', { teen_id: row.id, pin })
      setDone(true)
      onDone()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={Boolean(row)} onClose={onClose} title={row ? `Reset ${row.nickname}'s PIN` : 'Reset PIN'}>
      {done ? (
        <>
          <p className="ok" role="status">Done. Tell {row?.nickname} their new PIN. The old PIN no longer works, and they've been logged out on their phone.</p>
          <button type="button" className="btn wide" onClick={onClose}>Close</button>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <p className="fine" style={{ marginTop: 0 }}>Choose a new 6-digit PIN and tell {row?.nickname} in person.</p>
          <Field label="New PIN">
            {({ id }) => <PinInput id={id} value={pin} onChange={setPin} autoComplete="new-password" />}
          </Field>
          <Field label="Enter it again">
            {({ id }) => <PinInput id={id} value={pin2} onChange={setPin2} autoComplete="new-password" />}
          </Field>
          {error && <p className="err" role="alert">{error}</p>}
          <div className="two">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn pri" disabled={busy}>{busy ? 'Saving…' : 'Reset PIN'}</button>
          </div>
        </form>
      )}
    </Sheet>
  )
}
