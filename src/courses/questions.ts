// Money questions: answers written in advance and checked, not a chatbot. Facts only. Where a question
// asks what someone should do, `cant` says that it's theirs to decide, and a teen can send it to a parent.
export interface MoneyQuestion {
  id: string
  topic: Topic
  q: string
  a: string[]
  /** What the answer leaves to the family, or to someone licensed. */
  cant?: string
  /** The lesson that goes further. */
  lesson: string
  /** Other words people use for it. */
  words?: string
}
export type Topic = 'When prices fall' | 'What you own' | 'Your account here' | 'Growth and time' | 'Saving, spending and debt' | 'Work, tax and super' | 'Scams and sharp selling'
export const TOPICS: Topic[] = ['When prices fall', 'What you own', 'Your account here', 'Growth and time', 'Saving, spending and debt', 'Work, tax and super', 'Scams and sharp selling']

export const QUESTIONS: MoneyQuestion[] = [
  { id: 'sell-after-fall', topic: 'When prices fall', q: 'What happens when you sell after a fall?', lesson: 'c4-fall', words: 'should we sell lose panic drop crash down cash out', a: [
    'Until you sell, the number of units you own doesn’t change. Only the price does.',
    'Selling fixes the price at that day’s value. If the price rises later, that money doesn’t rise with it. If it falls further, that money doesn’t fall with it.',
    'Nobody can know in advance which one will happen.'],
    cant: 'Whether your family should sell. That depends on your family, and it’s a decision for your parent.' },
  { id: 'fund-to-zero', topic: 'When prices fall', q: 'Can a fund go to zero?', lesson: 'c2-index', words: 'lose everything all my money bankrupt broke worthless', a: [
    'A fund that holds hundreds of companies would only reach zero if every one of them became worthless at the same time. No broad share market fund in Australia has done that.',
    'It can still fall a long way. Broad share markets have dropped by about half more than once, and some took many years to get back.',
    'A single company is different. One company can fail, and its shares can go to zero.'],
    cant: 'How far any fund will fall next time, or how long it will take to recover. Nobody knows.' },
  { id: 'why-down', topic: 'When prices fall', q: 'Why is my account worth less than was put in?', lesson: 'c4-wild', words: 'negative red minus loss losing down value lower', a: [
    'Fund prices move every trading day. If they are lower today than when the money went in, the account is worth less than was put in.',
    'That is a normal part of investing, above all in the first months, when there hasn’t been much time for growth to build up. It can also last for years.',
    'Your number of units hasn’t changed. Each one is priced lower than it was.'] },
  { id: 'how-long-recover', topic: 'When prices fall', q: 'How long does it take to recover from a crash?', lesson: 'c4-time', words: 'back up again bounce years 2008', a: [
    'It has ranged from a few months to more than ten years. After the 2020 fall, Australian shares were back in a little over a year. After 2007, the price level took until 2019. Counting the dividends paid along the way, it was sooner.',
    'That is history. It isn’t a promise that the next fall will end, or how soon.'],
    cant: 'Whether the money you are looking at has that long to wait. That depends on what it’s for and when.' },
  { id: 'why-prices-move', topic: 'When prices fall', q: 'Why do prices move every day?', lesson: 'c5-priced', words: 'change up down daily market news', a: [
    'A price is the last amount a buyer and a seller agreed on. It moves when people change their minds about what a company will earn in the years ahead, or about interest rates.',
    'News only moves a price when it surprises people. That is why a company can report a record profit and see its shares fall.'] },
  { id: 'garden-not-shrink', topic: 'When prices fall', q: 'Why didn’t my garden shrink when prices fell?', lesson: 'c4-wild', words: 'plants grow weather smaller', a: [
    'The garden grows with money put in, time and things you learn. It never follows prices, so a fall can’t shrink it.',
    'The Money tab shows the real value in dollars, up or down. The weather over the garden gives a rough idea of the month.'] },

  { id: 'what-is-share', topic: 'What you own', q: 'What is a share?', lesson: 'c2-share', words: 'stock company own part', a: [
    'A share is one small, equal part of a company. If a company has 1,000 shares and you own 10, you own 1% of it.',
    'Owners share in what the company earns. They can be paid some of the profit, and the share can become worth more or less. If the company fails, owners are paid last, which can mean nothing.'] },
  { id: 'what-is-etf', topic: 'What you own', q: 'What is an ETF?', lesson: 'c2-index', words: 'exchange traded fund index basket', a: [
    'ETF stands for exchange-traded fund. It is one big basket of investments, cut into small units that people buy and sell on a share market.',
    'Many ETFs follow an index, which is a list with rules, such as “the 200 largest companies in Australia”. The fund holds what is on the list.',
    'Some hold shares, some hold bonds, some hold property. What is inside decides how it behaves.'] },
  { id: 'what-is-dividend', topic: 'What you own', q: 'What is a dividend?', lesson: 'c2-returns', words: 'distribution payment income paid franking', a: [
    'It is part of a company’s profit, paid to its owners. A fund collects dividends from everything it holds and passes them on. That payment is called a distribution.',
    'When it is paid, the price usually drops by about the same amount, because that money has left the company or the fund.',
    'It isn’t guaranteed. A company can cut it or stop it.'] },
  { id: 'what-is-bond', topic: 'What you own', q: 'What is a bond?', lesson: 'c4-bonds', words: 'loan lend government interest safe', a: [
    'A bond is a loan that can be bought and sold. A government or company borrows money, pays interest, and pays it back on a set date.',
    'Bond prices usually move less than share prices, but they do fall. When interest rates rise, older bonds that pay less are worth less.'] },
  { id: 'why-fee', topic: 'What you own', q: 'What does a fund’s fee pay for?', lesson: 'c6-fees', words: 'management cost percent charge expensive', a: [
    'It pays the company that runs the fund. It’s a small percentage of what you hold, each year. On $100, a fee of 0.20% is 20 cents a year.',
    'You never get a bill. It comes out of the fund a little each day, so it’s already in the price you see.',
    'Small differences add up over decades, because the fee also takes the growth that money would have made.'] },
  { id: 'shares-or-fund', topic: 'What you own', q: 'What is the difference between one share and a fund?', lesson: 'c4-two', words: 'better single stock etf diversify spread', a: [
    'One share depends on one company. A fund holds many, so one company’s bad year matters less.',
    'Spreading out lowers the risk that a single failure sinks everything. It doesn’t remove the risk that the whole market falls at once.'],
    cant: 'Which one suits your family. We only offer funds here, and your parent chooses them.' },
  { id: 'crypto', topic: 'What you own', q: 'Is crypto the same as shares?', lesson: 'c5-cheap', words: 'bitcoin ethereum coin digital', a: [
    'No. A share is part of a business that can earn money. A crypto coin has no earnings to share, so its price rests on what the next buyer will pay.',
    'Prices have moved far more than shares do, in both directions, and some coins have gone to zero. Lost passwords and scams are common, and it’s often impossible to get the money back.'],
    cant: 'Whether anyone should own it. It isn’t in this app.' },

  { id: 'who-owns', topic: 'Your account here', q: 'Whose money is it?', lesson: 'c2-share', words: 'mine belong trust parent own', a: [
    'Money added to your account is a gift to you. Your parent looks after it for you until you turn 18. That kind of arrangement is called a trust.',
    'Your parent chooses the funds and can only take money out for you, for something that benefits you. At 18 you can take the account over.',
    'Right now the app uses example prices, and no real money moves yet.'] },
  { id: 'why-parent-chooses', topic: 'Your account here', q: 'Why can’t I choose the funds?', lesson: 'c6-defend', words: 'pick buy myself control', a: [
    'In Australia, people under 18 generally can’t open a share account of their own. An adult holds it for them and makes the decisions.',
    'You can see everything: each fund, what it holds, what it costs and why it moved. The lessons teach you to judge a fund for yourself, so you’re ready when it’s your turn.'],
    cant: 'What your parent should choose. You can ask them why they chose what they did.' },
  { id: 'milestone', topic: 'Your account here', q: 'What happens when I reach a milestone?', lesson: 'c1-where', words: 'credits level jar goal invested', a: [
    'Your parent sets an amount, such as $100. When you have that many credits, you’ve reached the milestone. Your parent approves it, and that amount is invested from the cash account.',
    'The milestone decides when that money is invested. It isn’t extra money.'] },
  { id: 'why-waiting', topic: 'Your account here', q: 'Why is an order still waiting?', lesson: 'c2-trade', words: 'pending not bought weekend market open closed night', a: [
    'The share market is open on trading days from 10 am to 4 pm Sydney time. An order placed outside those hours waits for the next time it opens.',
    'The price can change before then, so the number of units can be a little different from what was shown.'] },
  { id: 'take-out', topic: 'Your account here', q: 'Can I take my money out?', lesson: 'c4-time', words: 'withdraw spend cash bank get', a: [
    'Not on your own before 18. Your parent can take money out, but only for something that’s for you.',
    'Investments are sold first, at that day’s price. That could be more or less than was put in.'],
    cant: 'Whether now is a good time. That’s one to talk through with your parent.' },
  { id: 'turn-18', topic: 'Your account here', q: 'What happens when I turn 18?', lesson: 'c6-long', words: 'adult birthday mine take over own name', a: [
    'You can take over the account. Your parent can’t stop that, because the money has been yours all along.',
    'From then on you decide what to hold, when to add and when to sell. Nothing has to be sold just because you turned 18.'] },
  { id: 'app-closes', topic: 'Your account here', q: 'What if this app shut down?', lesson: 'c2-trade', words: 'close bankrupt company disappear gone safe', a: [
    'Right now nothing would be lost, because the app uses example prices and no real money moves yet.',
    'With real money, investments are meant to be held separately from the app’s own money, so they still belong to you if the app closes. Before any real money moves, the app will say exactly who holds them.'] },

  { id: 'compound', topic: 'Growth and time', q: 'What is compound growth?', lesson: 'c1-curve', words: 'interest on interest compounding snowball exponential', a: [
    'It’s growth on top of growth. If $1,000 grows 6% in a year, it becomes $1,060. The next year, the 6% is worked out on $1,060, not on $1,000.',
    'Early on the difference is tiny. After decades it’s most of the total. $1,000 growing at a steady 6% for 50 years is about $18,400. Real investments never grow at a steady rate.'] },
  { id: 'start-small', topic: 'Growth and time', q: 'Is a small amount worth it?', lesson: 'c1-curve', words: 'little $10 enough start low', a: [
    'A small amount gets the same percentage growth as a big one. What makes it add up is time, and adding to it.',
    '$10 a month for 10 years is $1,200 put in, whatever the market does. Fees matter more on small amounts, above all any fixed fee.'],
    cant: 'How much your family should put in. Bills, savings for emergencies and debts usually come into that decision.' },
  { id: 'good-return', topic: 'Growth and time', q: 'What return should I expect?', lesson: 'c5-evidence', words: 'percent average year growth rate make earn', a: [
    'Nobody can tell you in advance. Over about a hundred years to 2019, Australian shares returned around 10% a year on average with dividends counted, says the Reserve Bank. That was about 6% after rising prices, and before fees and tax.',
    'Hardly any single year looks like the average. Some years are up 30%, some are down 30%. Past results are not a reliable guide to the next ten years.'] },
  { id: 'inflation', topic: 'Growth and time', q: 'What is inflation?', lesson: 'c1-inflation', words: 'prices rising cost of living worth less', a: [
    'It’s prices rising over time, so the same money buys less. If prices rise 3% in a year, something that cost $100 costs $103.',
    'If savings earn 2% while prices rise 3%, the balance goes up but it buys less than before.'] },
  { id: 'best-time', topic: 'Growth and time', q: 'Should we wait for a better time to buy?', lesson: 'c6-beat', words: 'timing market low dip when invest now later', a: [
    'Waiting only works if the price falls and you buy before it rises again. Even people who do this for a living mostly fail at it over many years.',
    'Adding the same amount on a schedule means buying at some high prices and some low ones. It takes the guess away. It doesn’t stop a loss when prices fall.'],
    cant: 'Whether to invest now. That’s your parent’s decision.' },

  { id: 'save-or-invest', topic: 'Saving, spending and debt', q: 'What is the difference between saving and investing?', lesson: 'c4-time', words: 'bank account or shares better', a: [
    'Savings in an Australian bank don’t go down in dollars, and they earn interest. Investments can grow more over a long time, but on any given day they can be worth less than was put in.',
    'So the date matters. Money needed soon can’t wait for a price to come back.'],
    cant: 'How much of each is right for you. A parent can help you match the money to the date it’s needed.' },
  { id: 'bank-safe', topic: 'Saving, spending and debt', q: 'Is money in a bank safe?', lesson: 'c3-bank', words: 'guarantee deposit collapse government 250000', a: [
    'The Australian Government guarantees deposits up to $250,000 for each person at each bank, building society or credit union that is licensed here.',
    'That covers the bank failing. It doesn’t cover money you send to a scammer, or inflation making it buy less.'] },
  { id: 'afterpay', topic: 'Saving, spending and debt', q: 'Is buy now, pay later free?', lesson: 'c1-debt', words: 'afterpay zip klarna instalments', a: [
    'It can be, if every payment is on time. Miss one and most charge a late fee. On a small purchase, that fee can be a big percentage.',
    'It’s a debt. Companies here only sign up people who are 18 or older, and since June 2025 they have to check your credit first.'] },
  { id: 'good-debt', topic: 'Saving, spending and debt', q: 'Is all debt bad?', lesson: 'c1-debt', words: 'borrow loan mortgage credit card hecs', a: [
    'Debt costs what it charges. A card at 20% doubles what you owe in about four years if you pay nothing. A home loan charges far less, and there’s a house at the end of it.',
    'Two questions sort most of it: what does it cost in total, and what do you have when it’s paid off?'] },
  { id: 'budget', topic: 'Saving, spending and debt', q: 'How do I stop my money disappearing?', lesson: 'c1-where', words: 'budget spending save broke where goes track', a: [
    'Turn small, regular costs into a yearly number. $6 three times a week is about $936 a year.',
    'Then move the part you want to keep on the day you’re paid, before anything else. What’s left is free to spend.'] },

  { id: 'first-job-tax', topic: 'Work, tax and super', q: 'Will I pay tax on my first job?', lesson: 'c3-tax', words: 'income tax free threshold tfn payg refund', a: [
    'In Australia, wages up to $18,200 in a financial year have no income tax. Above that, only the part above is taxed.',
    'Your boss may still take tax out of each pay. If too much was taken, you get it back when you lodge a tax return.'],
    cant: 'Your own tax. The Australian Taxation Office’s website has a free calculator, and you can call them.' },
  { id: 'invest-tax', topic: 'Work, tax and super', q: 'Is there tax on investments?', lesson: 'c6-long', words: 'capital gains cgt distribution trust', a: [
    'There can be. Money a fund pays out, and profit made when units are sold, can both count as income for that year.',
    'The rules for under-18s and for trusts are different from the rules for wages. The yearly tax summary in the app lists the numbers your family needs.'],
    cant: 'How much tax your family will pay. The Australian Taxation Office or a registered tax agent can.' },
  { id: 'what-is-super', topic: 'Work, tax and super', q: 'What is super?', lesson: 'c3-supers', words: 'superannuation retirement fund 12%', a: [
    'Superannuation is money your employer puts away for you on top of your pay. It’s invested, and you generally can’t touch it until you’re at least 60 and retired.',
    'The rate is 12% of your usual pay. If you’re under 18, you get it when you work more than 30 hours in a week for one employer.'] },
  { id: 'payslip-wrong', topic: 'Work, tax and super', q: 'What if my pay is wrong?', lesson: 'c3-payslip', words: 'underpaid hours missing boss fair work award', a: [
    'Compare your payslip with your own list of hours. Then tell your manager in writing, with the dates and the amount.',
    'If that doesn’t fix it, the Fair Work Ombudsman helps for free, at any age. It’s against the law to punish someone for asking.'] },

  { id: 'spot-scam', topic: 'Scams and sharp selling', q: 'How do I know if something is a scam?', lesson: 'c3-scam', words: 'fake text email link bank code phishing', a: [
    'Look for a push: hurry, secrecy, a prize or a threat. Real banks don’t ask for your PIN or a code, and don’t ask you to move money to a “safe” account.',
    'Stop, and contact the company yourself with a number from its real website or the back of the card. Never use the one in the message.'] },
  { id: 'been-scammed', topic: 'Scams and sharp selling', q: 'I think I’ve been scammed. What now?', lesson: 'c3-banktext', words: 'help lost money hacked sent password', a: [
    'Tell a parent and call your bank straight away. The faster they know, the better the chance of stopping it. Nobody will be angry that you spoke up quickly.',
    'Change any password you typed in. Report it at scamwatch.gov.au. If someone has your ID, IDCARE helps for free on 1800 595 160.',
    'If someone is threatening to share a photo of you, don’t pay. Tell an adult you trust, and report it at esafety.gov.au.'] },
  { id: 'guaranteed-returns', topic: 'Scams and sharp selling', q: 'Can an investment guarantee 10%?', lesson: 'c5-evidence', words: 'guaranteed safe high return double money', a: [
    'A high return with no risk doesn’t exist. If someone promises it, either the risk is hidden or it’s a scam.',
    'In Australia, businesses that sell or advise on investments need a licence. You can look a name up for free on moneysmart.gov.au.'] },
  { id: 'finfluencer', topic: 'Scams and sharp selling', q: 'Can I trust money tips on social media?', lesson: 'c5-hype', words: 'tiktok youtube influencer discord group chat stock tip', a: [
    'Some explain things well. Many are paid to promote something, or already own what they’re talking up.',
    'Three checks help. Are they paid to say it? Do they show their losses as well as their wins? Are they licensed? Giving financial advice without a licence is against the law in Australia.'],
    cant: 'Whether a tip will turn out right. Neither can the person giving it.' },
  { id: 'pump', topic: 'Scams and sharp selling', q: 'What is a pump and dump?', lesson: 'c5-bubble', words: 'group chat hype telegram coin share', a: [
    'A group buys something cheap, talks it up so others rush in, then sells to them at the high price. The price falls and the latecomers are left with the loss.',
    'Organising one is a crime. Joining in “early” usually means you’re the one being sold to.'] },
]
export const questionById = (id: string | undefined) => QUESTIONS.find((x) => x.id === id)

const plain = (t: string) => t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9$%]+/g, ' ').trim()
const SMALL = new Set('a an and are be can do does for how i if in is it my of on or our should the this to we what when why will with you your'.split(' '))
/** The questions that fit what was typed, best first. Whole words count most; the start of a word counts too. */
export function findQuestions(text: string): MoneyQuestion[] {
  const words = plain(text).split(' ').filter((w) => w && !SMALL.has(w))
  if (!words.length) return []
  return QUESTIONS.map((x) => {
    const q = ` ${plain(x.q)} `, more = ` ${plain(x.words ?? '')} `, a = ` ${plain(x.a.join(' '))} `
    let s = 0
    for (const w of words) {
      const root = w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w
      s += q.includes(` ${w} `) ? 6 : q.includes(` ${root}`) ? 4 : more.includes(` ${w} `) ? 4 : more.includes(` ${root}`) ? 3 : a.includes(` ${root}`) ? 1 : 0
    }
    return { x, s }
  }).filter((r) => r.s > 1).sort((a, b) => b.s - a.s).slice(0, 6).map((r) => r.x)
}
