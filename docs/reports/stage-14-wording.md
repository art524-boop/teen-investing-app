# Stage 14 wording changes

Every line in the app (screens, tours, glossary, help, push text, page titles, the install manifest) where the practice framing was removed or the wallet became the cash account. Generated from `git diff 545f411` (main before Stage 14): each "−" is the old line, "+" the nearest new line in the same change. Test files are not listed (they were updated to match). The legal documents are new text, in `supabase/migrations/*_052_*.sql` and `*_053_*.sql`.

```diff
# index.html
- <meta name="description" content="A family investing app for teens — practice money only." />
+ <meta name="description" content="A family investing app for Australian teens and their parents." />
# index.html
- <title>Teen Investing (practice)</title>
+ <title>Teen Investing</title>
# src/components/Celebrations.tsx
- add(`ord:${o.id}`, o.filled_at, { kind: 'filled', cat: byCode[big?.etf_code ?? '']?.category, title: `${fam.parentName} planted ${money(Number(o.amount))}`, sub: `in ${fundText} · bought at the market price. Practice mon
+ add(`ord:${o.id}`, o.filled_at, { kind: 'filled', cat: byCode[big?.etf_code ?? '']?.category, title: `${fam.parentName} planted ${money(Number(o.amount))}`, sub: `in ${fundText} · bought at the market price.` },
# src/components/Layout.tsx
- /** Every screen: the practice banner, the content, and the feedback button. */
+ /** Every screen: the demo banner (demo family only), the content, and the feedback button. */
# src/components/Layout.tsx
- document.title = `${title} · Teen Investing (practice)`
+ document.title = `${title} · Teen Investing`
# src/components/Layout.tsx
- /** One banner: practice money always; the demo family's banner also says it resets nightly. */
+ /** The demo family's banner (it says when the copy resets). Real families have no banner. */
# src/components/Layout.tsx
- if (fam?.isDemo) return <div className="banner" role="note" id="top-banner"><b>Demo family</b> · practice money · {demoTail()}</div>
+ if (fam?.isDemo) return <div className="banner" role="note" id="top-banner"><b>Demo family</b> · {demoTail()}</div>
# src/components/Layout.tsx
- return <div className="banner" role="note" id="top-banner"><b>Practice app</b> — no real money</div>
+ if (fam?.isDemo) return <div className="banner" role="note" id="top-banner"><b>Demo family</b> · {demoTail()}</div>
# src/components/plant13.tsx
- //   WhatsInside    "What's inside" a made-up fund, as a simple picture in plain words
+ //   WhatsInside    "What's inside" a fund, as a simple picture in plain words
# src/components/plant13.tsx
- <p className="hint" style={{ marginBottom: 0 }}>A made-up fund: this is a general example for practice, not a real fund's holdings. General information only, not advice.</p>
+ <p className="hint" style={{ marginBottom: 0 }}>A general example of what this kind of fund holds, not its exact holdings. Read the PDS for the details. General information, not advice.</p>
# src/components/plant13.tsx
- <p className="hint">Practice money only. General information, not advice.</p>
+ <p className="hint">General information, not advice.</p>
# src/components/rd.tsx
- /** The one disclaimer banner: practice money (the demo family also says how long it lasts). */
+ /** The demo family's banner (says how long the copy lasts). Real families have no banner. */
# src/components/rd.tsx
- ? <div className="rd-banner" role="note" id="top-banner"><b>Demo family</b> · practice money · {demoTail()}</div>
+ ? <div className="rd-banner" role="note" id="top-banner"><b>Demo family</b> · {demoTail()}</div>
# src/components/rd.tsx
- : <div className="rd-banner" role="note" id="top-banner"><b>Practice money</b> · not real money</div>}
+ ? <div className="rd-banner" role="note" id="top-banner"><b>Demo family</b> · {demoTail()}</div>
# src/components/rd.tsx
- useEffect(() => { document.title = `${title} · Teen Investing (practice)` }, [title])
+ useEffect(() => { document.title = `${title} · Teen Investing` }, [title])
# src/components/rd.tsx
- <p className="muted" style={{ marginTop: 4 }}>Short meanings of the words the app uses. Practice money only.</p>
+ <p className="muted" style={{ marginTop: 4 }}>Short meanings of the words the app uses.</p>
# src/garden/LiveGarden.tsx
- <p className="hint">Practice money. {plantSel.fund ?? plantSel.etfs.join(', ')} is a made-up fund for practice. General information only — not advice about any real fund.</p>
+ <p className="hint">{plantSel.fund ?? plantSel.etfs.join(', ')}: general information, not advice.</p>
# src/garden/LiveGarden.tsx
- <p className="small muted">Every credit you earn from tasks, shout-outs and lessons is a seed. When the jar is full, {m.parent} approves your milestone and the jar plants {money(m.z)} of practice money in your garden. 1 
+ <p className="small muted">Every credit you earn from tasks, shout-outs and lessons is a seed. When the jar is full, {m.parent} approves your milestone and the jar plants {money(m.z)} in your garden. 1 credit stands for 
# src/garden/LiveGarden.tsx
- {sheet?.k === 'weather' && <><p className="muted">{m.weatherLine || M.WEATHER_WORDS[m.weather].line} The weather shows how markets moved this calendar month and changes once a month. Your plants keep growing either way —
+ {sheet?.k === 'weather' && <><p className="muted">{m.weatherLine || M.WEATHER_WORDS[m.weather].line} The weather shows how markets moved this calendar month and changes once a month. Your plants keep growing either way —
# src/garden/LiveGarden.tsx
- <p className="hint">Practice money.</p>
+ (removed)
# src/garden/visitors.ts
- 'Everything in this app is practice money, so you can learn without risking real dollars.',
+ 'Prices go up and down. Your garden never shrinks, but the dollar values always show the real number.',
# src/lib/fundInside.ts
- // Stage 13 (Part A): "What's inside" each made-up fund, in plain words, plus the small helpers the
+ // Stage 13 (Part A): "What's inside" each fund, in plain words, plus the small helpers the
# src/lib/fundInside.ts
- // The funds are made up for practice, and the database has no holdings for them, so this table
+ // The database has no holdings data for the funds yet (until a data provider is chosen), so this
# src/lib/fundInside.ts
- // say it is a made-up example and general information only.
+ // show it say it is a general example, not the exact holdings, and general information only.
# src/lib/glossary.ts
- export const GENERAL_INFO = 'General information, not advice. Prices are made up for practice.'
+ export const GENERAL_INFO = 'General information, not advice. Past performance is not a reliable indicator of future performance.'
# src/lib/glossary.ts
- | 'practice' | 'autoinvest' | 'waiting' | 'diversification' | 'weather'
+ | 'cash' | 'autoinvest' | 'waiting' | 'diversification' | 'weather'
# src/lib/glossary.ts
- { id: 'milestone', word: 'Milestone', text: 'A parent sets an amount (at least $100, no upper limit) and the teen needs that many credits to reach the next level. When the parent approves, that much practice money is inv
+ { id: 'milestone', word: 'Milestone', text: 'A parent sets an amount (at least $100, no upper limit) and the teen needs that many credits to reach the next level. When the parent approves, that amount is invested from th
# src/lib/glossary.ts
- { id: 'steady', word: 'Steady plan', text: 'The parent sets an amount, how often (weekly, fortnightly or monthly), the split between funds and an auto-invest amount (at least $100). Practice money is added on the due day
+ { id: 'steady', word: 'Steady plan', text: 'The parent sets an amount, how often (weekly, fortnightly or monthly), the split between funds and an auto-invest amount (at least $100). On the due day at 9 am Sydney time the
# src/lib/glossary.ts
- { id: 'practice', word: 'Practice money', text: 'Pretend money for learning. Nothing here is real money, and the prices are made up.' },
+ { id: 'cash', word: 'Cash account', text: 'Each teen’s account has one. Money added by PayTo or bank transfer waits here until it is invested or withdrawn.' },
# src/lib/glossary.ts
- { id: 'autoinvest', word: 'Auto-invest amount', text: 'Part of the steady plan (at least $100). Practice money builds up until it reaches this amount, then it’s invested in the plan’s funds.' },
+ { id: 'autoinvest', word: 'Auto-invest amount', text: 'Part of the steady plan (at least $100). Money builds up until it reaches this amount, then it’s invested in the plan’s funds.' },
# src/lib/portfolio.ts
- // Stage 10: the practice portfolio numbers shared by parent and teen screens.
+ // Stage 10: the portfolio numbers shared by parent and teen screens.
# src/lib/portfolio.ts
- /** Daily practice value and money put in (portfolio_history), cached by teen, range and fills. */
+ /** Daily value and money put in (portfolio_history), cached by teen, range and fills. */
# src/lib/sources.ts
- // Stage 13 (Part C5): where a teen's practice money came from — "Earned by you (milestones)",
+ // Stage 13 (Part C5): where a teen's money came from — "Earned by you (milestones)",
# src/lib/supabase.ts
- const PUSHY = /\/rest\/v1\/(rpc\/(decide_submission|decide_shoutout|decide_module_credit|decide_idea|approve_milestone|approve_all|invest_now|add_practice_money|submit_quiz)|task_submissions|task_ideas|shoutouts)(\?|$)/
+ const PUSHY = /\/rest\/v1\/(rpc\/(decide_submission|decide_shoutout|decide_module_credit|decide_idea|approve_milestone|approve_all|invest_now|request_deposit|submit_quiz)|task_submissions|task_ideas|shoutouts)(\?|$)/
# src/pages/Demo.tsx
- <p className="lead">A parent (Alex) and a teen (Jamie) in their own practice family. You get a private copy for 24 hours, so nothing you try affects anyone else.</p>
+ <p className="lead">A parent (Alex) and a teen (Jamie) in their own demo family. You get a private copy for 24 hours, so nothing you try affects anyone else.</p>
# src/pages/Demo.tsx
- <p className="fine">Practice money only. The demo code opens only the demo family, never a real one.</p>
+ <p className="fine">The demo family, its money and its numbers are examples. The demo code opens only the demo family, never a real one.</p>
# src/pages/Help.tsx
- ['Is any of this real money?', 'No. Everything is practice money and the funds and prices are made up.'],
+ ['Where does the money go?', 'Into your teen’s account, held in your name as trustee for them (for example “Alex Smith ATF Jamie Smith”). You add money by PayTo or bank transfer, invest it in the funds you choose, and ca
# src/pages/Help.tsx
- ['What happens at a milestone?', 'When your teen has as many credits as the milestone amount, you approve it. That amount of practice money is invested in the milestone plan and the next learning topic unlocks.'],
+ ['What happens at a milestone?', 'When your teen has as many credits as the milestone amount, you approve it. That amount is invested from the cash account in the milestone plan and the next learning topic unlocks.'],
# src/pages/Intro.tsx
- ['milestone', 'Credits unlock milestones', 'When your teen reaches a level, you approve it and that amount is invested with practice money.'],
+ ['milestone', 'Credits unlock milestones', 'When your teen reaches a level, you approve it and that amount is invested.'],
# src/pages/Intro.tsx
- ['garden', 'Grow your garden', 'Every level invests practice money for you, and a plant appears in your garden.'],
+ ['garden', 'Grow your garden', 'Every level invests money for you, and a plant appears in your garden.'],
# src/pages/Notice.tsx
- /** Practice money and general-information notice. */
+ (removed)
# src/pages/Notice.tsx
- <Layout side="neutral" title="Practice money notice">
+ (removed)
# src/pages/Notice.tsx
- <h1>Practice money and general information</h1>
+ (removed)
# src/pages/Notice.tsx
- <h2 style={{ marginTop: 0 }}>Practice money only</h2>
+ (removed)
# src/pages/Notice.tsx
- <li>Every dollar in this app is practice money. Nothing is paid in, nothing is paid out, and nothing real is bought or sold.</li>
+ (removed)
# src/pages/Notice.tsx
- <li>"Add practice money" just changes a number in the app.</li>
+ (removed)
# src/pages/Notice.tsx
- <h2 style={{ marginTop: 0 }}>Made-up funds and prices</h2>
+ (removed)
# src/pages/Notice.tsx
- <li>The "EX" funds are examples. Their names, fees, risk levels and prices are made up.</li>
+ (removed)
# src/pages/Notice.tsx
- <li>Prices come from a made-up model, one price per trading day. They are not real market prices.</li>
+ (removed)
# src/pages/Notice.tsx
- <li>Past performance — real or made up — is not a reliable indicator of future performance.</li>
+ (removed)
# src/pages/Owner.tsx
- const STEP_NAMES: Record<string, string> = { teen: 'Add your teen', task: 'First task', milestone: 'Milestone', money: 'Practice money', invest: 'Investment', visit: 'Teen view', name: 'Name the garden', jar: 'Seed jar',
+ const STEP_NAMES: Record<string, string> = { teen: 'Add your teen', task: 'First task', milestone: 'Milestone', money: 'Add money', invest: 'Investment', visit: 'Teen view', name: 'Name the garden', jar: 'Seed jar', plan
# src/pages/Privacy.tsx
- <p className="lead">This is a test app run by two founding families. It uses practice money only. Here is exactly what it keeps, who can see it, and how to delete it.</p>
+ (removed)
# src/pages/Privacy.tsx
- <li><b>What your family does in the app:</b> tasks and their approvals, notes your teen types when finishing a task, shout-outs and task ideas, credits, quiz answers and scores, the practice wallet, practice orders and h
+ (removed)
# src/pages/Privacy.tsx
- <Sec title="What we never collect">
+ (removed)
# src/pages/Privacy.tsx
- <li><b>You</b> see everything for your family. Your teen sees their own tasks, credits, learning and garden, and everything about their own practice investments in dollars (value, funds, orders, wallet and plans). They c
+ (removed)
# src/pages/Privacy.tsx
- <li>No real money: everything is practice money, and the funds and prices are made up.</li>
+ (removed)
# src/pages/PrivacyTeen.tsx
- <li>Your parent sees your tasks, credits, learning and garden. You see all of your own practice investments in dollars. Other families and your brothers or sisters can't see yours.</li>
+ (removed)
# src/pages/PrivacyTeen.tsx
- <li>All the money here is practice money. The funds and prices are made up.</li>
+ (removed)
# src/pages/Start.tsx
- <p className="st-sub">A practice-money investing game for families.</p>
+ <p className="st-sub">A family investing app for Australian teens.</p>
# src/pages/Start.tsx
- <Link to="/privacy">Privacy policy</Link> · <Link to="/privacy/teen">Teen privacy guide</Link> · <Link to="/notice">Practice money notice</Link><br />
+ <Link to="/legal/privacy">Privacy policy</Link> · <Link to="/legal/teen_guide">Teen guide</Link> · <Link to="/legal">Legal documents</Link><br />
# src/pages/Start.tsx
- 'Milestones invest practice money.',
+ 'Milestones invest real dollars.',
# src/pages/Start.tsx
- const land = () => { setSeed(null); setPhase(4); onDone('Milestone approved: $100 of practice money is invested and a plant starts growing. Next card: Three ways to invest.') }
+ const land = () => { setSeed(null); setPhase(4); onDone('Milestone approved: $100 is invested and a plant starts growing. Next card: Three ways to invest.') }
# src/pages/Start.tsx
- const msg = [<><b>Jamie</b> ticked off “Mow the lawn”</>, <><b>Approved:</b> +10 credits</>, <><b>Jar full:</b> milestone reached</>, <><b>Approved:</b> $100 milestone</>, <><b>$100 invested</b> · practice money</>][phas
+ const msg = [<><b>Jamie</b> ticked off “Mow the lawn”</>, <><b>Approved:</b> +10 credits</>, <><b>Jar full:</b> milestone reached</>, <><b>Approved:</b> $100 milestone</>, <><b>$100 invested</b> · in Jamie's funds</>][ph
# src/pages/Start.tsx
- <Bed planted={phase >= 4} tag="$100 · practice" bedRef={bed} />
+ <Bed planted={phase >= 4} tag="$100 invested" bedRef={bed} />
# src/pages/Start.tsx
- {phase >= 4 && <Status done>Done: $100 of practice money is invested, and the next learning topic unlocks.</Status>}
+ {phase >= 4 && <Status done>Done: $100 is invested, and the next learning topic unlocks.</Status>}
# src/pages/Start.tsx
- text: 'Invest free wallet cash in a fund you choose, whenever you like (at least $50 a fund). Outside market hours it waits for the next open.',
+ text: 'Invest cash from the cash account in a fund you choose, whenever you like (at least $50 a fund). Outside market hours it waits for the next open.',
# src/pages/Start.tsx
- <Status done={done}>{done ? 'Use one, two or all three. Each one plants practice money in the same garden.' : `Try it: tap ${left.join(' and ') || 'the other ways'}.`}</Status>
+ <Status done={done}>{done ? 'Use one, two or all three. Each one plants money in the same garden.' : `Try it: tap ${left.join(' and ') || 'the other ways'}.`}</Status>
# src/pages/Start.tsx
- <li>Practice money only: no bank details, no real trades.</li>
+ <li>Your teen sees every dollar, but never your bank, tax or legal details.</li>
# src/pages/Start.tsx
- <h3 className="st-h3" id="st-never">What we never collect</h3>
+ <h3 className="st-h3" id="st-parent">What you add when you open their account</h3>
# src/pages/p/Account.tsx
- {item('Practice money and general-information notice', 'Draft — for internal review', '/notice')}
+ {item('General advice warning', 'General information, not personal advice', '/legal/advice_warning')}
# src/pages/p/Activity.tsx
- {r.amount && <div><span>Amount</span><b>{r.amount}{r.kind === 'money' && r.amount.startsWith('$') ? ' practice money' : ''}</b></div>}
+ {r.amount && <div><span>Amount</span><b>{r.amount}</b></div>}
# src/pages/p/Activity.tsx
- <p className="hint">These funds and prices are made up for practice. General information, not advice.</p>
+ <p className="hint">General information, not advice.</p>
# src/pages/p/Family.tsx
- {row('/parent/invest/steady', 'repeat', 'Steady plan', 'Regular practice money')}
+ {row('/parent/invest/steady', 'repeat', 'Steady plan', 'Regular deposits by PayTo')}
# src/pages/p/Home.tsx
- { k: 'money', t: 'Add practice money', d: 'Fill the practice wallet', to: '/parent/invest?add=1', done: Object.values(inv.wallets).some((w) => w.free_cash + w.steady_cash > 0) || inv.orders.length > 0 },
+ { k: 'money', t: 'Add money', d: 'By PayTo or bank transfer', to: '/parent/invest?add=1', done: Object.values(inv.wallets).some((w) => w.free_cash + w.steady_cash > 0) || inv.orders.length > 0 },
# src/pages/p/Home.tsx
- {w.teens.some((t) => t.planted > 0) && <p className="hint">Practice money.</p>}
+ (removed)
# src/pages/p/Invest.tsx
- return <PShell title="Invest"><Empty icon="👋" title="Add your teen first" text="Investing is done for a teen, with practice money." action={<Link className="b pri wide" to="/parent/add-teen">Add a teen</Link>} /></PShell
+ return <PShell title="Invest"><Empty icon="👋" title="Add your teen first" text="Each teen has their own investment account." action={<Link className="b pri wide" to="/parent/add-teen">Add a teen</Link>} /></PShell>
# src/pages/p/Invest.tsx
- <p className="muted">{offline ? 'The phone looks offline.' : "The server didn't answer."} Nothing has changed: the practice money and orders are as they were.</p>
+ <p className="muted">{offline ? 'The phone looks offline.' : "The server didn't answer."} Nothing has changed: the money and orders are as they were.</p>
# src/pages/p/Invest.tsx
- <FirstTip id="invest" inline target="#invest-cta" text="Tap Invest at the bottom to choose a fund and buy it with practice money." />
+ <FirstTip id="invest" inline target="#invest-cta" text="Tap Invest at the bottom to choose a fund and buy it with money from the cash account." />
# src/pages/p/Invest.tsx
- <div className="lbl" id="inv-total">{teen.nickname}'s practice investments</div>
+ <div className="lbl" id="inv-total">{teen.nickname}'s investments</div>
# src/pages/p/Invest.tsx
- <button type="button" className="walletchip" onClick={() => setWallet(true)} aria-label={`Practice wallet: ${money(free)} free. Open the wallet`}><Icon n="wallet" size={18} />Wallet <b>{money(free)}</b> free<Icon n="chev
+ <button type="button" className="walletchip" onClick={() => setWallet(true)} aria-label={`Cash account: ${money(free)} free. Open the cash account`}><Icon n="wallet" size={18} />Cash account <b>{money(free)}</b> free<Ico
# src/pages/p/Invest.tsx
- ) : <p className="muted">Nothing bought yet. Tap <b>Invest</b> below to buy a first fund with practice money.</p>}
+ ) : <p className="muted">Nothing bought yet. Tap <b>Invest</b> below to buy a first fund.</p>}
# src/pages/p/Invest.tsx
- <Sheet open={wallet} onClose={() => setWallet(false)} title="Practice wallet">
+ <Sheet open={wallet} onClose={() => setWallet(false)} title="Cash account">
# src/pages/p/Invest.tsx
- <p className="hint">Practice money only.</p>
+ <p className="hint">Money that isn't invested yet.</p>
# src/pages/p/Invest.tsx
- <button type="button" className="b pri wide" onClick={() => { setWallet(false); setAdd(true) }}>Add practice money</button>
+ <button type="button" className="b pri wide" onClick={() => { setWallet(false); setAdd(true) }}>Add money</button>
# src/pages/p/Invest.tsx
- sentence: 'Buy a fund once, with practice money from the wallet.',
+ sentence: 'Buy a fund once, with money from the cash account.',
# src/pages/p/Invest.tsx
- `Choose an amount, at least ${whole(inv.minPerEtf)}. It comes from the practice wallet.`,
+ `Choose an amount, at least ${whole(inv.minPerEtf)}. It comes from the cash account.`,
# src/pages/p/Invest.tsx
- 'On each due day at 9 am Sydney time, that much new practice money is added to the plan. It doesn\'t use the wallet.',
+ 'On each due day at 9 am Sydney time, that much is collected from your bank account by PayTo and added to the plan. It doesn\'t use the cash account.',
# src/pages/p/Invest.tsx
- `Approving invests that amount from the wallet and unlocks ${name}'s next learning topic.`,
+ `Approving invests that amount from the cash account and unlocks ${name}'s next learning topic.`,
# src/pages/p/Invest.tsx
- <p className="hint">Made-up price for {sydDate(q.date)}. One price per trading day.</p>
+ <p className="hint">Price for {sydDate(q.date)}. One price per trading day.</p>
# src/pages/p/Invest.tsx
- <h2 className="sec">Key facts <Info title="What is an ETF?" terms={['etf', 'market', 'practice']}><p>An ETF (exchange-traded fund) is one investment that holds many companies or bonds at once, so the money is spread out.
+ <h2 className="sec">Key facts <Info title="What is an ETF?" terms={['etf', 'market', 'cash']}><p>An ETF (exchange-traded fund) is one investment that holds many companies or bonds at once, so the money is spread out.</p>
# src/pages/p/Invest.tsx
- if (/wallet has/i.test(msg)) return { text: `Nothing was bought. ${msg}`, addMoney: true }
+ if (/wallet has|cash account has/i.test(msg)) return { text: `Nothing was bought. ${errorText({ message: msg })}`, addMoney: true }
# src/pages/p/Invest.tsx
- return { text: `Nothing was bought and no practice money moved. ${msg}`, addMoney: false }
+ return { text: `Nothing was bought and no money moved. ${msg}`, addMoney: false }
# src/pages/p/Invest.tsx
- <p className="hint">Practice money only. General information, not advice.</p>
+ <p className="hint">General information, not advice.</p>
# src/pages/p/Invest.tsx
- <p className="hint">Min {whole(inv.minPerEtf)} per fund · <b>{money(free)}</b> free in the wallet{over ? ' — that’s less than the total.' : ''}</p>
+ <p className="hint">Min {whole(inv.minPerEtf)} per fund · <b>{money(free)}</b> free in the cash account{over ? ' — that’s less than the total.' : ''}</p>
# src/pages/p/Invest.tsx
- {over && <button type="button" className="b wide" onClick={() => setAddMoney(true)}>Add practice money</button>}
+ {over && <button type="button" className="b wide" onClick={() => setAddMoney(true)}>Add money</button>}
# src/pages/p/Invest.tsx
- <div><dt>From</dt><dd>{teen.nickname}'s practice wallet<span className="muted">{money(free)} free now · {money(free - total)} after</span></dd></div>
+ <div><dt>From</dt><dd>{teen.nickname}'s cash account<span className="muted">{money(free)} free now · {money(free - total - fee.fee)} after</span></dd></div>
# src/pages/p/Invest.tsx
- <div className="when"><dt>When</dt><dd id="order-when">{when}{!mkt.open && <span className="muted">In {countdown(mkt.untilOpen)}. You can cancel it until then. The made-up price may be different at the open.</span>}</dd>
+ <div className="when"><dt>When</dt><dd id="order-when">{when}{!mkt.open && <span className="muted">In {countdown(mkt.untilOpen)}. You can cancel it until then. The price may be different at the open.</span>}</dd></div>
# src/pages/p/Invest.tsx
- {needAck && <label className="ack"><input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} /><span>I understand this is general information, not advice, and uses practice money only. <span class
+ {needAck && <label className="ack"><input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} /><span>I understand this is general information, not advice, and I've read the fund's PDS and TMD. <sp
# src/pages/p/Invest.tsx
- {problem && <div className="card soft" role="alert" id="order-problem"><p style={{ margin: 0 }}>{problem.text}</p>{problem.addMoney && <button type="button" className="b wide" style={{ marginTop: 10 }} onClick={() => set
+ {problem && <div className="card soft" role="alert" id="order-problem"><p style={{ margin: 0 }}>{problem.text}</p>{problem.addMoney && <button type="button" className="b wide" style={{ marginTop: 10 }} onClick={() => set
# src/pages/p/Invest.tsx
- say(`Order cancelled. ${o ? money(o.amount) : 'The money'} is back in the wallet.`)
+ say(`Order cancelled. ${o ? money(o.amount) : 'The money'} is back in the cash account.`)
# src/pages/p/Invest.tsx
- <div className="row gap"><p className="hint" style={{ margin: 0 }}>Orders buy Mon–Fri, 10 am–4 pm Sydney time.</p><Info title="When orders buy" terms={['market', 'waiting', 'milestone']}><p>Inside market hours an order b
+ <div className="row gap"><p className="hint" style={{ margin: 0 }}>Orders buy Mon–Fri, 10 am–4 pm Sydney time.</p><Info title="When orders buy" terms={['market', 'waiting', 'milestone']}><p>Inside market hours an order b
# src/pages/p/Invest.tsx
- {!inv.loading && !inv.error && !list0.length && <Empty id="orders-empty" icon="🧾" title="No orders yet" text="An order buys a fund with practice money. Nothing has been bought yet, so start with a fund." action={<Link cl
+ {!inv.loading && !inv.error && !list0.length && <Empty id="orders-empty" icon="🧾" title="No orders yet" text="An order buys a fund with money from the cash account. Nothing has been bought yet, so start with a fund." act
# src/pages/p/Invest.tsx
- <p style={{ marginTop: 0 }}>Nothing will be bought. <b>{money(asking.amount)}</b> of practice money goes back to {teen?.nickname ? `${teen.nickname}'s` : 'the'} wallet.</p>
+ <p style={{ marginTop: 0 }}>Nothing will be bought. <b>{money(asking.amount)}</b> goes back to {teen?.nickname ? `${teen.nickname}'s` : 'the'} cash account.</p>
# src/pages/p/Invest.tsx
- <p className="hint">Practice money only.</p>
+ (removed)
# src/pages/p/Invest.tsx
- return <label className="ack"><input type="checkbox" checked={tick} onChange={(e) => onTick(e.target.checked)} /><span>I understand this is general information, not advice, and uses practice money only. <span className="
+ return <label className="ack"><input type="checkbox" checked={tick} onChange={(e) => onTick(e.target.checked)} /><span>I understand this is general information, not advice, and I've read the fund's PDS and TMD. <span cla
# src/pages/p/Invest.tsx
- <HowItWorks id="steady" {...ways.steady} terms={['steady', 'autoinvest', 'practice']} />
+ <HowItWorks id="steady" {...ways.steady} terms={['steady', 'autoinvest', 'cash']} />
# src/pages/p/Invest.tsx
- : <><div className="big">Off</div><div className="muted">Turn it on to add practice money regularly.</div></>}
+ : <><div className="big">Off</div><div className="muted">Turn it on to invest regularly.</div></>}
# src/pages/p/Invest.tsx
- <h2 className="sec">The plan <Info title="Milestones" terms={['milestone', 'credits', 'waiting']}><p>Your teen earns credits from tasks, shout-outs and lessons. When they have enough for the next level, you review it: ap
+ <h2 className="sec">The plan <Info title="Milestones" terms={['milestone', 'credits', 'waiting']}><p>Your teen earns credits from tasks, shout-outs and lessons. When they have enough for the next level, you review it: ap
# src/pages/p/Invest.tsx
- <p className="hint">Each level needs that many credits, and invests that amount from the wallet.</p>
+ <p className="hint">Each level needs that many credits, and invests that amount from the cash account.</p>
# src/pages/p/Invest.tsx
- const problem = !Object.keys(split).length ? 'Set up the milestone plan first.' : parts.bad.length ? 'A fund in the milestone plan would be under the minimum per fund.' : free < amount ? `The wallet has ${money(free)} fr
+ const problem = !Object.keys(split).length ? 'Set up the milestone plan first.' : parts.bad.length ? 'A fund in the milestone plan would be under the minimum per fund.' : free < amount ? `The cash account has ${money(fre
# src/pages/p/Invest.tsx
- <div><span>From the wallet</span><b>{money(amount)}</b></div>
+ <div><span>From the cash account</span><b>{money(amount)}</b></div>
# src/pages/p/Invest.tsx
- <div><span>Wallet after</span><b>{money(free - amount)}</b></div>
+ <div><span>Cash account after</span><b>{money(free - amount)}</b></div>
# src/pages/p/Invest.tsx
- {free < amount && <button type="button" className="b wide" onClick={() => setAddMoney(true)}>Add practice money</button>}
+ {free < amount && <button type="button" className="b wide" onClick={() => setAddMoney(true)}>Add money</button>}
# src/pages/p/common.tsx
- /** Stage 12b: the small "Wallet $950" chip on parent Home. It opens the practice wallet with
+ /** Stage 12b: the small "Cash $950" chip on parent Home. It opens the cash account with Add money
# src/pages/p/common.tsx
- *  Add money, and its number follows the wallet as soon as money is added or invested. */
+ *  and Withdraw, and its number follows the account as soon as money is added or invested. */
# src/pages/p/common.tsx
- <button type="button" className="walletchip sm" id="wallet-chip" onClick={() => setOpen(true)} aria-label={`Practice wallet: ${money(free)} free. Open the wallet`}>
+ <button type="button" className="walletchip sm" id="wallet-chip" onClick={() => setOpen(true)} aria-label={`Cash ${money(free)}, free to invest. Open the cash account`}>
# src/pages/p/common.tsx
- <Icon n="wallet" size={16} /><span aria-hidden="true">Wallet <b>{inv.loading && !w ? '…' : money(free)}</b></span>
+ <Icon n="wallet" size={16} /><span aria-hidden="true">Cash <b>{inv.loading && !w ? '…' : money(free)}</b></span>
# src/pages/p/common.tsx
- <Sheet open={open} onClose={() => setOpen(false)} title="Practice wallet">
+ <Sheet open={open} onClose={() => setOpen(false)} title="Cash account">
# src/pages/p/common.tsx
- <p className="hint">Practice money only. {teen.nickname}'s wallet has no limit.</p>
+ <p className="hint">{teen.nickname}'s cash account holds money that isn't invested yet.</p>
# src/pages/p/common.tsx
- <button type="button" className="b pri wide" id="wallet-add" onClick={() => { setOpen(false); setAdd(true) }}>Add practice money</button>
+ <button type="button" className="b pri wide" id="wallet-add" onClick={() => { setOpen(false); setAdd(true) }}>Add money</button>
# src/pages/p/common.tsx
- /* ------------------------------------------------------------------ Add practice money */
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- *  amounts, no wallet limit), a live "Wallet after", then a coin-drop confirmation with
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- const free = inv.wallets[teen.id]?.free_cash ?? 0
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- const [done, setDone] = useState<{ added: number; wallet: number } | null>(null)
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- const { error } = await supabase.rpc('add_practice_money', { p_teen: teen.id, p_amount: n, p_idempotency_key: key })
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- const wallet = cents(free + n)
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- setDone({ added: n, wallet })
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- say(`${money(n)} practice money added. Wallet now ${money(wallet)}.`)
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- <Sheet open={open} onClose={onClose} title={done ? 'Practice money added' : 'Add practice money'}>
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- <span className="cd-wallet"><Icon n="wallet" size={48} /></span>
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- <p className="center muted" style={{ marginTop: 0 }}>is in {teen.nickname}'s practice wallet.<br />Wallet now: <b>{money(done.wallet)}</b></p>
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- <p className="hint center">Practice money only.</p>
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- <p className="center am-after" id="addmoney-after" aria-live="polite">Wallet now {money(free)}<br /><b>Wallet after: {money(cents(free + (ok ? n : 0)))}</b></p>
+ export { AddMoneySheet } from './cash'
# src/pages/p/common.tsx
- <p className={problem ? 'err' : 'hint'} id="addmoney-hint" role={problem ? 'alert' : undefined}>{problem || `Practice money only. It goes into ${teen.nickname}'s practice wallet.`}</p>
+ export { AddMoneySheet } from './cash'
# src/pages/parent/DeleteFamily.tsx
- tasks, credits, learning progress, the practice wallet, orders and holdings, the activity log, invite codes and any
+ tasks, credits, learning progress, the cash account, deposits, withdrawals, orders and holdings, account details (legal, identity and bank), the activity log, invite codes and any
# src/pages/parent/InviteCard.tsx
- try { await navigator.share({ title: 'Your invite code', text: `Your invite code for our family's practice investing app: ${invite.code} (works once). Open ${window.location.origin} and tap "I'm a teen".` }) } catch { /*
+ try { await navigator.share({ title: 'Your invite code', text: `Your invite code for our family's investing app: ${invite.code} (works once). Open ${window.location.origin} and tap "I'm a teen".` }) } catch { /* cancelle
# src/pages/parent/SignUp.tsx
- <Field label="Password" hint="At least 10 characters. Your password protects your family's practice account." error={errs.password}>
+ <Field label="Password" hint="At least 10 characters. Your password protects your family's account." error={errs.password}>
# src/pages/parent/TwoStep.tsx
- issuer: 'Teen Investing (practice)',
+ issuer: 'Teen Investing',
# src/pages/t/Garden.tsx
- <p className="hint">Practice money. Plants grow with deposits and time held — never with price, so the garden never shrinks.</p>
+ <p className="hint">Plants grow with deposits and time held — never with price, so the garden never shrinks.</p>
# src/pages/t/Me.tsx
- <p className="hint">Practice money: each level invests {money(st.z)} of {fam.parentName}'s practice pledge for you.</p>
+ <p className="hint">Each level invests {money(st.z)} of {fam.parentName}'s pledge for you.</p>
# src/pages/t/Money.tsx
- <div className="lbl" id="m-total">Your practice investments</div>
+ <div className="lbl" id="m-total">Your investments</div>
# src/pages/t/Money.tsx
- <h2 className="sec">Your funds <Info title="Where your money comes from" terms={['credits', 'milestone', 'steady', 'etf']}><p>{fam.parentName} invests practice money for you. Each milestone you reach adds money to your f
+ <h2 className="sec">Your funds <Info title="Where your money comes from" terms={['credits', 'milestone', 'steady', 'etf']}><p>{fam.parentName} invests for you. Each milestone you reach adds money to your funds, and a ste
# src/pages/t/Money.tsx
- </> : <Empty icon="🌱" title="No funds yet" text={`Funds are where your practice money grows. Your first one arrives with your first milestone, when ${fam.parentName} invests for you.`} action={<Link className="b wide" to
+ </> : <Empty icon="🌱" title="No funds yet" text={`Funds are where your money grows. Your first one arrives with your first milestone, when ${fam.parentName} invests for you.`} action={<Link className="b wide" to="/teen/t
# src/pages/t/Money.tsx
- <div className="card mini" aria-busy={totalLoading}><div className="lbl">Wallet</div>{totalLoading
+ <div className="card mini" aria-busy={totalLoading}><div className="lbl">Cash</div>{totalLoading
# src/pages/t/Money.tsx
- <p className="hint">Made-up price for {auDate(f.price_date)}: {money(f.price)} a unit. One price per trading day. Past performance is not a reliable indicator of future performance.</p>
+ <p className="hint">Price for {auDate(f.price_date)}: {money(f.price)} a unit. One price per trading day. Past performance is not a reliable indicator of future performance.</p>
# src/tour/Tour.tsx
- <p>Your teen can join, earn credits and watch the garden grow. Practice money only.</p>
+ <p>Your teen can join, earn credits and watch the garden grow.</p>
# src/tour/tours.ts
- { on: /^\/parent\/invest\/milestones$/, target: '[data-tour="milestone"]', text: (c) => `Every ${c.z} credits, you invest $${c.z} of practice money.`, wait: 'next', orEvent: 'milestone-saved' },
+ { on: /^\/parent\/invest\/milestones$/, target: '[data-tour="milestone"]', text: (c) => `Every ${c.z} credits, you invest $${c.z}.`, wait: 'next', orEvent: 'milestone-saved' },
# src/tour/tours.ts
- key: 'money', title: 'Add practice money', beats: [
+ key: 'money', title: 'Add money', beats: [
# src/tour/tours.ts
- { path: '/parent/invest?add=1', on: /^\/parent\/invest$/, target: '[data-tour="keypad"]', text: 'Type any amount, then add it. Practice money only.', wait: 'money-added' },
+ { path: '/parent/invest?add=1', on: /^\/parent\/invest$/, target: '[data-tour="keypad"]', text: 'Type any amount, then add it.', wait: 'money-added' },
# src/tour/tours.ts
- { on: /^\/parent\/invest$/, target: '[data-tour="money-done"]', text: 'Coins in the wallet. Now you can try an investment.', wait: 'next', reward: 'coin' },
+ { on: /^\/parent\/invest$/, target: '[data-tour="money-done"]', text: 'Money on its way to the cash account. Now you can try an investment.', wait: 'next', reward: 'coin' },
# vite.config.ts
- name: 'Teen Investing (practice)',
+ name: 'Teen Investing',
# vite.config.ts
- description: 'A family investing app for teens — practice money only.',
+ description: 'A family investing app for Australian teens and their parents.',
```
