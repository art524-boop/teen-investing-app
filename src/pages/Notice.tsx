import { Layout } from '../components/Layout'
import { Back, Draft } from './Privacy'

/** Practice money and general-information notice. */
export default function Notice() {
  return (
    <Layout side="neutral" title="Practice money notice">
      <Back />
      <h1>Practice money and general information</h1>
      <Draft />
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Practice money only</h2>
        <ul>
          <li>Every dollar in this app is practice money. Nothing is paid in, nothing is paid out, and nothing real is bought or sold.</li>
          <li>There is no broker, no bank account and no real investment behind the app.</li>
          <li>"Add practice money" just changes a number in the app.</li>
        </ul>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Made-up funds and prices</h2>
        <ul>
          <li>The "EX" funds are examples. Their names, fees, risk levels and prices are made up.</li>
          <li>Prices come from a made-up model, one price per trading day. They are not real market prices.</li>
          <li>Past performance — real or made up — is not a reliable indicator of future performance.</li>
        </ul>
      </div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>General information, not advice</h2>
        <p style={{ margin: 0 }}>Anything the app says about funds, risk or investing is general information for learning. It doesn't take into account anyone's goals, money or needs, and it isn't a recommendation to buy or sell anything.</p>
      </div>
    </Layout>
  )
}
