// Stage 15 (A10): one page to print and keep with the family's papers. No passwords, no codes.
import { Link } from '../../lib/router'
import { asksDetails, useAccount } from '../../lib/account'
import { useFamily } from '../../lib/familyData'
import { APP_NAME } from '../../lib/app'
import { longDate } from '../../lib/invest'
import { Flow, RowsLoading, useBack } from '../../components/rd'

export default function FamilyFile() {
  const back = useBack('/parent/family')
  const { acct, error } = useAccount()
  const fam = useFamily()
  return (
    <Flow side="parent" title="If something happens to you" onBack={back} footer={<button type="button" className="b pri wide" id="file-print" onClick={() => window.print()}>Print this page</button>}>
      <p className="noprint">Print this and keep it with your will or family papers. It has no passwords, PINs or codes, and you should never write those on it.</p>
      {error && <p className="err" role="alert">{error}</p>}
      {!acct && !error && <RowsLoading rows={3} label="Loading…" />}
      {acct && <article className="sheet" id="family-file">
        <h2>{APP_NAME}: what our family has</h2>
        <p className="muted">Printed {longDate(new Date().toISOString())}. Family: {fam.familyName}.</p>
        <h3>Accounts</h3>
        <ul>{acct.teens.map((t) => <li key={t.teen_id}><b>{t.account_name ?? `${t.nickname} (details not finished)`}</b><br />Account reference {t.reference}</li>)}</ul>
        <p>“ATF” means “as trustee for”. The investments belong to the young person. The adult named first looks after them until the young person takes over at 18 or later.</p>
        {asksDetails(acct) && <><h3>Bank account it pays to</h3>
        <p>{acct.bank ? `${acct.bank.account_name}, ending ${acct.bank.account_last3}` : 'None added yet.'}</p></>}
        <h3>What to do</h3>
        <ol>
          <li>Go to {window.location.host} and choose “Get help”. You don’t need a login.</li>
          <li>Give the account reference above and tell us what happened: a death, a serious illness, or a family separating.</li>
          <li>We pause money going out while we check who is asking. We’ll ask for papers, such as a death certificate, a will, or a court order.</li>
          <li>Nothing is sold and nobody loses access while we work it out.</li>
        </ol>
        <h3>Our notes</h3>
        <p>Our solicitor or executor: ______________________________</p>
        <p>Where our papers are kept: ______________________________</p>
      </article>}
      <p className="noprint hint">Changed something? Print it again. <Link to="/help/ask">Ask us a question</Link></p>
    </Flow>
  )
}
