// Short guides for parents. Facts and ways to talk; never what to buy, hold or sell. The minutes shown are
// worked out from the words, so they stay true when a guide is edited.
export interface Guide { id: string; title: string; lead: string; parts: { h: string; p?: string[]; li?: string[] }[]; /** A lesson to do together. */ lesson: string }
export const GUIDES: Guide[] = [
  {
    id: 'when-it-falls', title: 'When the value falls: what to say', lesson: 'c4-fall',
    lead: 'It will happen, probably in the first year. What your teen remembers is how you took it.',
    parts: [
      { h: 'What is normal', p: [
        'Share markets fall often. A drop of 10% from a recent high has turned up in most years somewhere, and a drop of about half has happened more than once in the last hundred years.',
        'Markets have come back from past falls, sometimes in months and sometimes after more than ten years. That is history, and nobody can promise it for the next one.'] },
      { h: 'Say it first', p: [
        'Your teen can see the same number you can. If they find it before you mention it, silence can look like worry, or like a secret.',
        'One sentence is enough: “The value is down this month. That happens. Do you want to look at why?”'] },
      { h: 'Say what you know, and what you don’t', li: [
        'What you know: how many units there are, which funds they are in, what each fund holds, and what was put in.',
        'What you don’t: whether it falls further, when it turns, or if this one is different.',
        'Why you chose the plan you chose, and what the money is for. That answer doesn’t change with the price.'] },
      { h: 'Words that help', li: [
        '“We still own the same number of units. Each one has a lower price today.”',
        '“I don’t know when it will change, and neither does anyone on the news.”',
        '“We picked an amount we could leave alone. That’s why we don’t have to decide anything today.” (Only if it’s true for you.)'] },
      { h: 'Words that don’t', li: [
        '“Don’t worry, it always comes back.” It might take longer than anyone expects, and then they stop believing you.',
        '“We lost $40.” If you haven’t sold, say “it’s worth $40 less today”.',
        '“I should have seen it coming.” It teaches that someone could have.'] },
      { h: 'If you do decide to change something', p: [
        'That is your call to make. Tell your teen the reason in plain words, and say if part of it was how you felt. Seeing an adult separate the two is worth more than any lesson here.'] },
    ],
  },
  {
    id: 'your-own-money', title: 'How much to tell a teen about your own money', lesson: 'c1-where',
    lead: 'They don’t need your salary. They need to see how choices get made.',
    parts: [
      { h: 'Choices teach more than numbers', p: [
        'A teen who hears “we earn this much” learns one fact. A teen who hears “we kept the old car so we could do the trip” learns how it works.',
        'You can share the whole trade-off without a single dollar figure.'] },
      { h: 'Share one real decision', p: ['Pick something small, from this month, that is already settled. Then walk through it:'], li: [
        'What the options were.',
        'What each one cost, and what you’d give up.',
        'What you chose, and what you’re still not sure about.'] },
      { h: 'Tell them about one that went wrong', p: [
        'A phone plan you never cancelled, a loan that cost more than you thought, shares you bought because a friend did. It shows that mistakes are ordinary and can be survived. It also makes it far easier for them to tell you about theirs.'] },
      { h: 'If they ask what you earn', p: [
        'You can answer, or not. “I’d rather keep that private, but ask me how we decide things” is honest. If you do tell them, say who else it’s private from, because teens talk.'] },
      { h: 'When money is tight', li: [
        'Say what is changing and what isn’t: “We’re skipping takeaway for a while. School and home stay the same.”',
        'Don’t ask them to keep it secret from the other parent, and don’t make them the person you worry with.',
        'Let them help if they offer, with something that ends. It isn’t their job to fix it.'] },
      { h: 'If you need someone to talk to', p: [
        'The National Debt Helpline is free and confidential, on weekdays: 1800 007 007. They help people sort out bills and debts, and they won’t sell you anything.'] },
    ],
  },
  {
    id: 'handing-over', title: 'Handing the account over at 18', lesson: 'c6-defend',
    lead: 'The money has been theirs all along. On their eighteenth birthday, so are the decisions.',
    parts: [
      { h: 'What changes on the day', li: [
        'They can take the account over. Your yes isn’t needed, and you can’t stop it.',
        'Until they do, you keep looking after it for them.',
        'Nothing has to be sold. The same units can move into their name.',
        'After that, you can only see the account if they show you.'] },
      { h: 'What they decide alone', li: [
        'What to hold, when to add, when to sell, and what to spend it on.',
        'Whether to ask you. Whether they do depends mostly on how the next few years go.'] },
      { h: 'What to practise together first', p: ['Start a year or two before. Each of these takes a few minutes.'], li: [
        'At 16, they explain what each fund holds and what it costs. You listen.',
        'Before you invest, ask what they would do and why. You still decide. Tell them where you agreed and where you didn’t.',
        'Read one yearly tax summary side by side. Find the total and the fee.',
        'Talk through a fall before one happens: “If this dropped by a quarter in your first month, what would you do?”',
        'Agree what each of you hopes the money is for. Hopes, not rules.'] },
      { h: 'If they want to spend it all', p: [
        'They can, and saying so out loud helps. Ask what it’s worth to them now and what it might be worth later. Then ask what they’d think of the choice at 25. If they still want the car, it’s their car.'] },
      { h: 'Things to sort out near the date', li: [
        'Their own email and phone, so the account isn’t tied to yours.',
        'Their own tax file number, if they don’t have one from a job.',
        'A strong password that isn’t shared with anyone, including you.',
        'Right now this app uses example prices and no real money moves, so there is nothing to hand over yet.'] },
    ],
  },
]
export const guideById = (id: string | undefined) => GUIDES.find((g) => g.id === id)
/** Reading time at about 200 words a minute. */
export const minutes = (g: Guide) => Math.max(1, Math.round([g.lead, ...g.parts.flatMap((x) => [x.h, ...(x.p ?? []), ...(x.li ?? [])])].join(' ').split(/\s+/).length / 200))
