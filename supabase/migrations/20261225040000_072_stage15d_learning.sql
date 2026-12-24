-- Stage 15 D (T1, T2, S10, T3, T7, T9, T10, F6): the bigger question bank, attempts held by the server,
-- credits per lesson, a question to talk about, the teen's own goal, a plainer home and fund details.

-- ------------------------------------------------------------------ question bank: 25 per lesson
alter table public.questions add column level smallint not null default 2 check (level between 1 and 3);
alter table public.question_answers add column source text;
alter table public.question_answers add column checked_on date;
comment on column public.questions.level is '1 easy, 2 middle, 3 hard. A quiz takes four, four and two.';
update public.questions set level = case when sort_order <= 4 then 1 when sort_order <= 8 then 2 else 3 end;

create temporary table new_q (id text, module_id text, sort_order smallint, level smallint, prompt text, options text[], correct smallint, why text, source text) on commit drop;
insert into new_q values
  ('m1-q11', 'm1', 11, 1, 'Which spending usually comes first in a budget?', array['Things on sale this week', 'Things your friends are buying', 'Things you need, like food and transport'], 2, 'Needs come first because you can''t easily go without them. Sales and friends don''t change what you need.', null),
  ('m1-q12', 'm1', 12, 1, 'Money coming in, like pocket money or wages, is called…', array['Interest', 'Income', 'Expenses'], 1, 'Income is money coming in. Expenses are money going out, and interest is only one kind of income.', null),
  ('m1-q13', 'm1', 13, 1, 'Your phone plan costs the same every month. It is a…', array['One-off cost', 'Kind of income', 'Fixed cost'], 2, 'A fixed cost stays the same each time, so it is easy to plan for.', null),
  ('m1-q14', 'm1', 14, 1, 'You earn $50 and spend $35. How much is left to save?', array['$25', '$85', '$15'], 2, '$50 − $35 = $15. Adding them instead of taking away gives $85.', null),
  ('m1-q15', 'm1', 15, 1, 'Which of these is a cost that changes from month to month?', array['A gym fee of $40 a month', 'Eating out with friends', 'A yearly bus pass'], 1, 'How often you eat out is up to you, so the cost moves. The other two are set prices.', null),
  ('m1-q16', 'm1', 16, 2, 'You forgot that your netball fees are due once a year. What helps next time?', array['Set a little aside each month for yearly costs', 'Leave yearly costs out of the budget', 'Borrow the money every year'], 0, 'Splitting a yearly cost over 12 months stops it from being a surprise.', null),
  ('m1-q17', 'm1', 17, 2, 'A $90 jacket is 20% off. What do you pay?', array['$70', '$88', '$72'], 2, '20% of $90 is $18, and $90 − $18 = $72. 20% off is not the same as $20 off.', null),
  ('m1-q18', 'm1', 18, 2, 'A free trial asks for card details. What should you check first?', array['When it starts to charge, and how to cancel', 'Whether it has a nice logo', 'How many people have joined'], 0, 'Many free trials turn into paid plans by themselves. Knowing the date lets you cancel in time.', null),
  ('m1-q19', 'm1', 19, 2, 'Three subscriptions cost $8, $12 and $15 a month. What do they cost in a year?', array['$420', '$35', '$350'], 0, '$8 + $12 + $15 = $35 a month, and $35 × 12 = $420 a year. Small monthly costs add up.', null),
  ('m1-q20', 'm1', 20, 2, 'Which plan for $40 of birthday money keeps a goal moving?', array['Save $25 for the goal and enjoy $15', 'Spend $25 and hope for more', 'Spend it all, then start saving'], 0, 'Deciding the saving part first keeps the goal moving and still leaves some to enjoy.', null),
  ('m1-q21', 'm1', 21, 2, 'A shop shows a $200 price crossed out and $80 beside it. What does that tell you for sure?', array['Only that it costs $80 today', 'That it is worth $200', 'That you are saving $120'], 0, 'You only save if you were going to buy it anyway. Otherwise you are spending $80.', null),
  ('m1-q22', 'm1', 22, 3, 'You want a $360 bike in 9 months and have $90. How much a month do you need?', array['$40', '$50', '$30'], 2, '$360 − $90 = $270 to go, and $270 ÷ 9 = $30. Forgetting the $90 gives $40.', null),
  ('m1-q23', 'm1', 23, 3, 'Your budget shows you spend $10 more than you earn each week. Which fixes it?', array['Cut a want or earn a bit more', 'Move the $10 to next week', 'Stop writing it down'], 0, 'The gap only closes when less goes out or more comes in. Moving it makes next week harder.', null),
  ('m1-q24', 'm1', 24, 3, 'A 1-litre juice is $4 and a 250 ml one is $1.50. Which costs less per litre?', array['They cost the same', 'The 250 ml juice', 'The 1-litre juice'], 2, 'Four 250 ml juices make a litre and cost $6, so the big one is cheaper per litre. It only saves money if you drink it.', null),
  ('m1-q25', 'm1', 25, 3, 'What is an ''opportunity cost''?', array['What you give up when you choose something else', 'A fee for missing a sale', 'The cheapest price you can find'], 0, 'Every dollar can be used once. Choosing one thing means giving up the next best thing.', null),
  ('m2-q11', 'm2', 11, 1, 'Money you put into a bank account is called a…', array['Dividend', 'Withdrawal', 'Deposit'], 2, 'A deposit goes in. A withdrawal comes out, and a dividend is paid by a company to its owners.', null),
  ('m2-q12', 'm2', 12, 1, 'The first amount you put in, before any interest, is sometimes called the…', array['Principal', 'Balance fee', 'Bonus'], 0, 'The principal is your own starting money. Interest is worked out on it.', null),
  ('m2-q13', 'm2', 13, 1, 'Which helps savings grow the most over years?', array['Moving money in and out often', 'Taking the interest out each month', 'Leaving the interest in the account'], 2, 'Interest left in the account earns interest too. Taking it out stops that.', null),
  ('m2-q14', 'm2', 14, 1, 'An interest rate of 4% a year on $200 pays about how much in a year?', array['$8', '$4', '$80'], 0, '4% of $200 is $8. 4% is $4 for each $100.', null),
  ('m2-q15', 'm2', 15, 1, 'Why might you keep savings apart from spending money?', array['So you don''t spend them by accident', 'So prices stop rising', 'So the bank pays you twice'], 0, 'A separate account makes savings harder to dip into without thinking.', null),
  ('m2-q16', 'm2', 16, 2, 'You save $10 a week. About how much is that in a year, before interest?', array['$520', '$120', '$365'], 0, 'There are 52 weeks in a year, and 52 × $10 = $520.', null),
  ('m2-q17', 'm2', 17, 2, 'An account pays 5% only if you add $50 a month. You miss a month. What often happens?', array['You pay a fine to the government', 'You get a lower rate for that month', 'You lose your savings'], 1, 'Bonus rates have rules. Miss one and you usually get the smaller base rate for that month.', null),
  ('m2-q18', 'm2', 18, 2, 'A term deposit means you…', array['Lend money to a friend', 'Agree to leave money in for a set time', 'Can take money out at any time for free'], 1, 'You agree to a set time, often for a set rate. Taking money out early can cost you some interest.', null),
  ('m2-q19', 'm2', 19, 2, 'Which pays more on $1,000 over one year?', array['0.3% a month, without compounding', '$35 a year', '4% a year'], 2, '4% is $40. 0.3% a month is about $36. Turning each into dollars per year makes them easy to compare.', null),
  ('m2-q20', 'm2', 20, 2, 'The Reserve Bank aims to keep inflation between…', array['0% and 1%', '2% and 3%', '5% and 10%'], 1, 'The Reserve Bank''s target is 2 to 3 per cent. A little inflation is normal, a lot makes planning hard.', 'https://www.rba.gov.au/education/resources/explainers/what-is-monetary-policy.html'),
  ('m2-q21', 'm2', 21, 2, 'Inflation is 3%. A $20 pizza will cost about how much in a year, if it rises the same?', array['$23.00', '$20.60', '$20.03'], 1, '3% of $20 is 60 cents. Some prices rise more than inflation, and some less.', null),
  ('m2-q22', 'm2', 22, 3, 'Money doubles in about how many years at 6% a year, compounding?', array['12 years', '24 years', '6 years'], 0, 'A handy guess is 72 ÷ the rate, and 72 ÷ 6 = 12. It is only a guide.', null),
  ('m2-q23', 'm2', 23, 3, '$100 earns 10% a year, compounding. What is it after 2 years?', array['$120', '$110', '$121'], 2, 'Year 1 makes $110. Year 2 pays 10% of $110, which is $11, so $121. The extra $1 is interest on interest.', null),
  ('m2-q24', 'm2', 24, 3, 'Your savings earn 4% and prices rise 3%. What you can buy…', array['Shrinks by 3%', 'Grows by 4%', 'Grows by about 1%'], 2, 'The difference between the two is what you really gain. This is called the real return.', null),
  ('m2-q25', 'm2', 25, 3, 'Deposits in Australian banks are protected up to how much for each person at each bank?', array['$25,000', 'No limit', '$250,000'], 2, 'The Financial Claims Scheme covers up to $250,000 for each account holder at each bank, building society or credit union.', 'https://www.apra.gov.au/financial-claims-scheme/overview-financial-claims-scheme'),
  ('m3-q11', 'm3', 11, 1, 'A payslip shows…', array['Your hours, pay, tax and super', 'Your bank password', 'Your school marks'], 0, 'Payslips list what you earned, what was taken out and any super, so you can check it.', 'https://www.fairwork.gov.au/pay-and-wages/paying-wages/pay-slips'),
  ('m3-q12', 'm3', 12, 1, '''Casual'' work usually means…', array['You don''t get paid', 'Your hours can change from week to week', 'You work the same hours for years'], 1, 'Casual shifts can change. Casual workers usually get a higher hourly rate instead of paid holidays.', null),
  ('m3-q13', 'm3', 13, 1, 'Who should you give your Tax File Number to?', array['Your friends, so they can keep it safe', 'Anyone who messages you about a job', 'Your employer, bank or super fund when they ask properly'], 2, 'A TFN can be used to pretend to be you, so share it only with those who really need it.', null),
  ('m3-q14', 'm3', 14, 1, 'You worked 6 hours at $18 an hour. What is your gross pay (before tax)?', array['$24', '$180', '$108'], 2, '6 × $18 = $108 before any tax. That is the gross amount.', null),
  ('m3-q15', 'm3', 15, 1, 'Your gross pay (before tax) is $600 and $60 tax is taken out. Your net pay is…', array['$540', '$60', '$660'], 0, 'Net is what you take home: $600 − $60 = $540.', null),
  ('m3-q16', 'm3', 16, 2, 'An employer must give you a payslip within…', array['A year, if you ask', '1 month of pay day', '1 working day of pay day'], 2, 'Fair Work says within 1 working day of pay day, even if you are on leave. It can be on paper or electronic.', 'https://www.fairwork.gov.au/pay-and-wages/paying-wages/pay-slips'),
  ('m3-q17', 'm3', 17, 2, 'A ''trial shift'' lasts two whole weeks with no pay. That is…', array['A warning sign; ask Fair Work', 'Fine if the boss is friendly', 'Normal for every first job'], 0, 'A short test to show you can do the job can be fine. Weeks of unpaid work usually aren''t.', null),
  ('m3-q18', 'm3', 18, 2, 'What is a tax return for?', array['Working out if you paid too much or too little tax', 'Applying for a job', 'Paying your phone bill'], 0, 'It compares the tax you paid with the tax you owed. If you paid too much, you get some back.', null),
  ('m3-q19', 'm3', 19, 2, 'Your payslip shows 10 hours but you worked 14. What do you do first?', array['Post about it online', 'Say nothing and hope it changes', 'Ask your boss, showing your own record of hours'], 2, 'Mistakes happen. Your own notes make it easy to fix. Fair Work can help if it isn''t.', null),
  ('m3-q20', 'm3', 20, 2, 'Which of these is a skill you can earn money from as a small job?', array['Entering prize draws', 'Mowing lawns for neighbours', 'Guessing share prices'], 1, 'Work gives you pay for effort. Guessing and prize draws are chance, not income you can plan on.', null),
  ('m3-q21', 'm3', 21, 2, 'A job ad asks you to pay $80 for ''training'' before you start. That is…', array['A loan you will get back', 'A normal cost of working', 'A common sign of a job scam'], 2, 'Real employers pay you, not the other way around. Asking for money first is a warning sign.', null),
  ('m3-q22', 'm3', 22, 3, 'You earn $15 an hour. A $75 game costs you how many hours of work, before tax?', array['5 hours', '1 hour', '15 hours'], 0, '$75 ÷ $15 = 5 hours. Turning a price into hours is a good way to decide if it is worth it.', null),
  ('m3-q23', 'm3', 23, 3, 'For most people living in Australia, income tax for a year is worked out on earnings…', array['Only after you turn 18', 'From the first dollar', 'Above $18,200'], 2, 'The first $18,200 is the tax-free threshold for residents. Tax can still be taken from a pay and come back after a tax return.', 'https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents'),
  ('m3-q24', 'm3', 24, 3, 'Working for cash with no payslip can mean you…', array['Pay less rent', 'Miss out on super and proof of your hours', 'Earn more leave'], 1, 'No records means it is hard to prove what you are owed, including super and injury cover.', null),
  ('m3-q25', 'm3', 25, 3, 'Penalty rates are…', array['A tax on young workers', 'Higher pay for times like Sundays and public holidays', 'Money taken away for being late'], 1, 'Many awards pay more for weekends, public holidays or late nights. They are a rate you receive, not a fine.', null),
  ('m4-q11', 'm4', 11, 1, 'You tap your card and the money leaves your account straight away. It is a…', array['Gift card', 'Credit card', 'Debit card'], 2, 'A debit card uses the money you have. A credit card adds to what you owe.', null),
  ('m4-q12', 'm4', 12, 1, 'Why check your bank transactions?', array['Because it''s the law', 'To make interest go up', 'To spot anything you didn''t buy'], 2, 'Finding a strange payment early gives the bank the best chance to stop it.', null),
  ('m4-q13', 'm4', 13, 1, 'You lose your bank card. What do you do first?', array['Post a photo of a new one', 'Wait a week to see if it turns up', 'Lock it in the app or call the bank'], 2, 'Locking takes seconds and can be undone if you find it. Waiting gives someone else time to use it.', null),
  ('m4-q14', 'm4', 14, 1, 'Which is safest to do on free public Wi-Fi?', array['Read the news', 'Log in to your bank through a link in a message', 'Enter your card number on a new shop''s site'], 0, 'Save banking for a network you trust, and always open the app yourself, never from a link.', null),
  ('m4-q15', 'm4', 15, 1, 'A two-step code sent to your phone is for…', array['Anyone who asks nicely', 'You only', 'You and the bank''s staff'], 1, 'Real bank staff never need your code. Anyone asking for it is trying to get in.', null),
  ('m4-q16', 'm4', 16, 2, 'A friend''s account messages: ''Lost my phone, need $100 now.'' What do you do?', array['Send $100 to be kind', 'Call or see them another way first', 'Send $50 to be safe'], 1, 'Accounts get hacked. A quick call on a number you already had shows if it is really them.', null),
  ('m4-q17', 'm4', 17, 2, 'Which web address is most likely your bank''s real one?', array['The first ad in a search', 'The one you typed or saved yourself', 'The one in a text message'], 1, 'Fake sites copy the look and pay for ads. Typing it yourself or using the app avoids both.', null),
  ('m4-q18', 'm4', 18, 2, 'An adult buys a $60 top with ''buy now, pay later'' and misses a payment. What can happen?', array['A late fee is added', 'The price goes down', 'The shop pays the rest'], 0, 'Late fees can make a small buy cost a lot more. Missed payments can also affect borrowing later.', null),
  ('m4-q19', 'm4', 19, 2, 'Someone asks to put money through your account and lets you keep $50. This is…', array['A bank promotion', 'An easy, safe job', 'A crime called money muling'], 2, 'Moving money for others can be moving stolen money. It can lose you your account and lead to charges.', null),
  ('m4-q20', 'm4', 20, 2, 'A credit card owes $500 and only the smallest repayment is made each month. The debt…', array['Can take years to clear and cost a lot of interest', 'Is gone in a few months', 'Stops growing'], 0, 'Small repayments mostly cover interest, so the amount owed hardly moves.', null),
  ('m4-q21', 'm4', 21, 2, 'A caller says they''re from the bank and tells you to move money to a ''safe account''. You…', array['Move it quickly', 'Hang up and call the number on your card', 'Give them your password to check'], 1, 'Banks don''t ask you to move money to keep it safe. Calling back on a known number checks it.', null),
  ('m4-q22', 'm4', 22, 3, 'After a scam, someone offers to get your money back for a fee. It is most likely…', array['A government service', 'A second scam', 'Your bank''s new team'], 1, 'Scammers often come back pretending to help. Real help from the bank, police or IDCARE doesn''t need a fee first.', 'https://moneysmart.gov.au/check-and-report-scams/what-to-do-if-youve-been-scammed'),
  ('m4-q23', 'm4', 23, 3, 'A $1,000 loan charges 20% a year. After one year with nothing paid back, you owe about…', array['$200', '$1,020', '$1,200'], 2, '20% of $1,000 is $200, added to the $1,000 you still owe.', null),
  ('m4-q24', 'm4', 24, 3, 'Why use a different password for each site?', array['One leak can''t open your other accounts', 'It makes sites load faster', 'Shops ask for it'], 0, 'Leaked passwords are tried on other sites. A password manager can remember them for you.', null),
  ('m4-q25', 'm4', 25, 3, 'Where can you report a scam in Australia?', array['Scamwatch', 'Your local library', 'The stock exchange'], 0, 'Reporting to Scamwatch helps warn others. If money is gone, contact your bank first.', 'https://moneysmart.gov.au/check-and-report-scams/what-to-do-if-youve-been-scammed'),
  ('m5-q11', 'm5', 11, 1, 'Which of these is an investment?', array['A movie ticket', 'A new pair of shoes', 'Units in a fund that owns companies'], 2, 'An investment may grow or pay income. Shoes and tickets are things you use.', null),
  ('m5-q12', 'm5', 12, 1, 'The money an investment pays you while you hold it is called…', array['Income', 'A refund', 'A fee'], 0, 'Income, like dividends or interest, is one way to earn. A rise in value is the other.', null),
  ('m5-q13', 'm5', 13, 1, 'You invest $100 and it is now worth $90. Your investment has…', array['Stayed the same', 'Fallen by $10', 'Risen by $10'], 1, 'Values can go down. $100 − $90 is a fall of $10, or 10%.', null),
  ('m5-q14', 'm5', 14, 1, 'Which money is best kept in the bank, not invested?', array['Money for next month''s school camp', 'Money you''ve set aside for the long run', 'Money for ten years away'], 0, 'Money needed soon shouldn''t be at risk of a fall just before you need it.', null),
  ('m5-q15', 'm5', 15, 1, 'Investing in shares is best thought of as…', array['Winning a prize', 'Lending money to a friend', 'Becoming a part-owner of businesses'], 2, 'Shares are ownership. How the business does over years is what matters most.', null),
  ('m5-q16', 'm5', 16, 2, '$200 grows to $230. What is the growth as a percentage?', array['15%', '30%', '23%'], 0, '$30 ÷ $200 = 0.15, which is 15%.', null),
  ('m5-q17', 'm5', 17, 2, 'Which two things make up the total return on a share?', array['Fees plus tax', 'Change in price plus dividends', 'Price plus the fee to trade'], 1, 'You can gain from the price rising and from income paid along the way. Looking at only one misses part of the story.', null),
  ('m5-q18', 'm5', 18, 2, 'Why do people often clear expensive debt before investing?', array['Debt disappears by itself', 'Investing is illegal with debt', 'The debt''s interest is certain; investment returns aren''t'], 2, 'Paying off a 20% debt saves 20% for sure. No investment can promise that.', null),
  ('m5-q19', 'm5', 19, 2, 'A teen adds $20 a month for 5 years. How much did they put in?', array['$240', '$100', '$1,200'], 2, '5 years is 60 months, and 60 × $20 = $1,200. Any growth or loss is on top of that.', null),
  ('m5-q20', 'm5', 20, 2, 'What does ''long term'' usually mean for investing in shares?', array['At least five years', 'Until next weekend', 'One school term'], 0, 'Five years or more gives time to recover from falls, though nothing is certain.', null),
  ('m5-q21', 'm5', 21, 2, 'Someone says ''this can''t lose''. The honest answer is that…', array['You should borrow to buy it', 'Every investment has some risk', 'It must be a good one'], 1, 'No real investment is risk free. People promising that often want your money.', null),
  ('m5-q22', 'm5', 22, 3, '$100 falls 20%, then rises 20%. It is now worth…', array['$96', '$100', '$104'], 0, 'It falls to $80. 20% of $80 is only $16, so it reaches $96. A fall needs a bigger rise to make it back.', null),
  ('m5-q23', 'm5', 23, 3, 'Two people invest $1,000. One starts at 15 and one at 25, with the same return. At 45, who has more?', array['The one who started at 15', 'They have the same', 'The one who started at 25'], 0, 'Ten more years of compounding makes the difference, even with the same money and return.', null),
  ('m5-q24', 'm5', 24, 3, 'Why isn''t last month''s rise a good reason to buy?', array['Rises are always mistakes', 'Prices must fall after a rise', 'It says little about what happens next'], 2, 'One month is mostly noise. The reasons to invest should still make sense if the price had fallen.', null),
  ('m5-q25', 'm5', 25, 3, 'A person puts all their savings in and then needs some a month later, after a fall. What was the mistake?', array['Not checking the price every hour', 'Investing money they needed soon', 'Buying on the wrong day'], 1, 'The fall was normal. Having no cash set aside turned it into a real loss.', null),
  ('m6-q11', 'm6', 11, 1, 'ETF stands for…', array['Easy transfer finance', 'Exchange traded fund', 'Extra tax fee'], 1, 'It is a fund you can buy and sell on a stock exchange.', 'https://moneysmart.gov.au/managed-funds-and-etfs/exchange-traded-funds-etfs'),
  ('m6-q12', 'm6', 12, 1, 'Buying one unit of a fund that follows 200 companies gives you…', array['Shares in one company of your choice', 'A job at one of them', 'A small slice of all 200'], 2, 'The fund owns the shares. Your unit is a slice of everything it holds.', null),
  ('m6-q13', 'm6', 13, 1, 'Who sets the price of a share on the exchange?', array['Buyers and sellers agreeing on a price', 'The government', 'The company''s boss each morning'], 0, 'Each trade happens when a buyer and a seller agree. More buyers than sellers pushes prices up.', null),
  ('m6-q14', 'm6', 14, 1, 'What is a stock exchange?', array['A kind of bank loan', 'A place where shares are bought and sold', 'A shop that swaps clothes'], 1, 'The exchange matches buyers and sellers. In Australia the main one is the ASX.', null),
  ('m6-q15', 'm6', 15, 1, 'The ASX is closed on…', array['Rainy days', 'Weekends', 'Tuesdays'], 1, 'The normal trading day is Monday to Friday, except public holidays.', null),
  ('m6-q16', 'm6', 16, 2, 'After you buy an ETF on the ASX, the trade is finished (settled)…', array['Two business days later', 'Within a minute', 'Two months later'], 0, 'Australian trades settle two business days after the trade. That is when units and money officially swap.', 'https://moneysmart.gov.au/managed-funds-and-etfs/exchange-traded-funds-etfs'),
  ('m6-q17', 'm6', 17, 2, 'You own 10 units at $25 each. They rise to $27. Your holding is worth…', array['$270', '$20', '$250'], 0, '10 × $27 = $270. You are up $20, but the holding is worth the whole $270.', null),
  ('m6-q18', 'm6', 18, 2, 'An index fund tries to…', array['Beat every other fund', 'Match the market it follows', 'Never fall'], 1, 'It copies its index, up or down, minus a small fee. It doesn''t try to pick winners.', null),
  ('m6-q19', 'm6', 19, 2, 'An ''active'' fund is one where…', array['Prices never change', 'A manager chooses what to buy', 'Nothing is ever sold'], 1, 'Active managers pick investments. That often costs more, and doing better isn''t certain.', 'https://moneysmart.gov.au/managed-funds-and-etfs/exchange-traded-funds-etfs'),
  ('m6-q20', 'm6', 20, 2, 'A fund pays you part of the income it earned. This payment is called…', array['A deposit', 'A discount', 'A distribution'], 2, 'Funds pass on dividends and interest they receive as distributions.', null),
  ('m6-q21', 'm6', 21, 2, 'When you own an ETF, who owns the companies'' shares inside it?', array['The fund, on behalf of its investors', 'You, with your name on each share', 'The stock exchange'], 0, 'You own units in the fund, and the fund holds the shares.', null),
  ('m6-q22', 'm6', 22, 3, 'An ETF of overseas shares can change in value even when those shares don''t, because…', array['The ASX moves house', 'Overseas shares have no price', 'The Australian dollar moves'], 2, 'The shares are priced in other money. If the Australian dollar rises, they are worth fewer dollars here.', 'https://moneysmart.gov.au/managed-funds-and-etfs/exchange-traded-funds-etfs'),
  ('m6-q23', 'm6', 23, 3, 'You invest $100 in units that cost $40 each and parts of units are allowed. You get…', array['2.5 units', '2 units', '4 units'], 0, '$100 ÷ $40 = 2.5. Where only whole units are sold, you''d get 2 and have $20 left.', null),
  ('m6-q24', 'm6', 24, 3, 'Two funds follow the same index. What is most useful to compare?', array['Their fees and how closely they follow it', 'Which name is shorter', 'Their logos'], 0, 'They hold nearly the same things, so cost and accuracy are the main differences.', null),
  ('m6-q25', 'm6', 25, 3, 'A fund''s ''net asset value'' per unit is…', array['The price of its first unit', 'Its yearly fee', 'What its holdings are worth for each unit'], 2, 'Add up what the fund owns, take away what it owes and divide by the units. The market price is usually close to it.', 'https://moneysmart.gov.au/managed-funds-and-etfs/exchange-traded-funds-etfs'),
  ('m7-q11', 'm7', 11, 1, 'Which usually swings in value the most from year to year?', array['Shares', 'A savings account', 'A term deposit'], 0, 'Shares can rise or fall a lot in a year. Bank savings don''t jump around.', null),
  ('m7-q12', 'm7', 12, 1, 'If something promises a high return with no risk, it is…', array['A normal savings account', 'Probably a scam or a mistake', 'Something banks must offer'], 1, 'Higher returns come with higher risk. A promise of both is a warning sign.', null),
  ('m7-q13', 'm7', 13, 1, 'A ''defensive'' investment is one that usually…', array['Moves less in value', 'Grows fastest', 'Belongs to the army'], 0, 'Cash and good-quality bonds are often called defensive because they tend to be steadier.', null),
  ('m7-q14', 'm7', 14, 1, 'Why does having more time help you take more risk?', array['There''s longer to recover from falls', 'Risk goes away after a year', 'Older people aren''t allowed shares'], 0, 'Falls can take years to recover. With time, you don''t have to sell while prices are low.', null),
  ('m7-q15', 'm7', 15, 1, 'The chance that prices in the shops rise faster than your money grows is called…', array['Weather risk', 'Password risk', 'Inflation risk'], 2, 'Even very safe cash can lose buying power. That is a quieter kind of risk.', null),
  ('m7-q16', 'm7', 16, 2, 'Fund A moved between −3% and +8% a year. Fund B moved between −25% and +35%. Which is more volatile (swings more)?', array['They are the same', 'Fund B', 'Fund A'], 1, 'Volatile means wide swings. Fund B''s range is much wider, up and down.', null),
  ('m7-q17', 'm7', 17, 2, 'Australian Government bonds (loans to the government) are often seen as lower risk than one company''s shares because…', array['The government is less likely to fail to pay', 'They can''t change in price', 'They always pay more'], 0, 'A government can usually pay its loans. Bond prices do still move, especially when interest rates change.', null),
  ('m7-q18', 'm7', 18, 2, 'You feel sick when your fund drops 5%. This may mean…', array['You should check it more often', 'The fund is broken', 'Your mix is riskier than suits you'], 2, 'A mix you can stick with is better than one that makes you sell in a panic.', null),
  ('m7-q19', 'm7', 19, 2, 'What usually happens to the average yearly return as you hold a broad share fund for longer?', array['It swings more with every year', 'It swings less between very good and very bad', 'It is certain to double'], 1, 'Over many years good and bad years partly balance out. It still isn''t a promise.', null),
  ('m7-q20', 'm7', 20, 2, 'Which question is most useful before taking more risk?', array['What is everyone buying?', 'Which has the best name?', 'What would I do if it fell by a third?'], 2, 'Shares have fallen by a third or more before. Knowing your plan helps you keep to it.', null),
  ('m7-q21', 'm7', 21, 2, 'An investment is hard to sell quickly at a fair price. It has…', array['Liquidity risk', 'No risk', 'Free insurance'], 0, 'Things like houses or collectables can take time to sell. Big listed funds are usually easier.', null),
  ('m7-q22', 'm7', 22, 3, 'A fund falls 25%. What rise brings it back to the start?', array['25%', '50%', 'About 33%'], 2, '$100 falls to $75, and $25 ÷ $75 is about 33%. Bigger falls need much bigger rises.', null),
  ('m7-q23', 'm7', 23, 3, 'Someone with money for a car in one year and for age 40 could sensibly…', array['Keep the car money in cash and think about longer-term choices for the other goal', 'Put it all in shares', 'Put it all in one company'], 0, 'Each goal has its own time, so each can have its own level of risk.', null),
  ('m7-q24', 'm7', 24, 3, 'A ''return'' of 8% sounds good. What else do you need to know?', array['The colour of the chart', 'How much risk was taken, and over how long', 'Who else bought it'], 1, '8% from a wild ride in one lucky year is different from a steady average over ten.', null),
  ('m7-q25', 'm7', 25, 3, 'Borrowing money to invest…', array['Is the usual way for teens to start', 'Removes the risk', 'Makes gains and losses bigger'], 2, 'If the value falls you still owe the whole loan. That is why it is much riskier.', null),
  ('m8-q11', 'm8', 11, 1, '''Don''t put all your eggs in one basket'' is about…', array['Cooking', 'Saving on fees', 'Diversification'], 2, 'If one basket drops, the others are fine. The same goes for investments.', null),
  ('m8-q12', 'm8', 12, 1, 'Which mix is spread across the most types of investment?', array['Shares, bonds and cash', 'One savings account and nothing else', 'Shares in three banks'], 0, 'Different types often behave differently. Three banks can all have a bad year together.', null),
  ('m8-q13', 'm8', 13, 1, 'You own shares in one airline. Planes are grounded for a month. What would have helped?', array['Checking the price more', 'Buying more of the same airline', 'Owning other kinds of companies too'], 2, 'One event hit everything you own. Other industries may not be affected.', null),
  ('m8-q14', 'm8', 14, 1, 'A fund that holds companies in many countries is a…', array['Local fund', 'Global fund', 'Cash fund'], 1, 'Global funds spread money across countries, so one country''s bad year matters less.', null),
  ('m8-q15', 'm8', 15, 1, 'A ''sector'' is…', array['One slice of pizza', 'A group of similar businesses, like health or energy', 'A type of bank card'], 1, 'Sectors group companies that do similar things, and they often move together.', null),
  ('m8-q16', 'm8', 16, 2, 'Your mix was 50% shares and 50% bonds (loans to governments and companies). Shares rose, and now it''s 60/40. To rebalance you…', array['Buy more shares', 'Move some from shares back to bonds', 'Do nothing for ever'], 1, 'Rebalancing goes back to the mix you chose, so risk doesn''t creep up.', null),
  ('m8-q17', 'm8', 17, 2, 'How much of the world''s share market do Australian shares make up?', array['A small part, a few per cent', 'About half', 'About a quarter'], 0, 'Australia is a small part of the world market, so a global fund reaches many more companies.', null),
  ('m8-q18', 'm8', 18, 2, 'Australia''s biggest companies are mostly…', array['Banks and miners', 'Film studios', 'Car makers'], 0, 'A fund of only Australian shares leans on those two sectors. Global funds add others, like technology and health.', null),
  ('m8-q19', 'm8', 19, 2, 'Which pair adds the least new variety?', array['A share fund and a bond fund', 'Two funds that follow the same 200 companies', 'An Australian fund and a global fund'], 1, 'Two funds that own the same things are one basket with two handles.', null),
  ('m8-q20', 'm8', 20, 2, 'In a big market crash, a diversified mix…', array['Always rises', 'Can still fall, but usually less than its riskiest part', 'Can''t fall'], 1, 'Spreading out softens the blow. It doesn''t stop it.', null),
  ('m8-q21', 'm8', 21, 2, 'Can you have a well spread mix with just one fund?', array['Yes, if that fund itself holds many different things', 'Only if it''s an expensive fund', 'No, you always need ten'], 0, 'What counts is what is inside, not how many funds you own.', null),
  ('m8-q22', 'm8', 22, 3, 'You have $600: $300 in a world fund and $300 in a technology fund. The world fund also holds big technology companies. So…', array['None is in technology', 'More than half your money may be in technology-style companies', 'Exactly half is in technology'], 1, 'The overlap counts too. Looking inside funds shows your real mix.', null),
  ('m8-q23', 'm8', 23, 3, 'Fund X is down 10% and Fund Y is up 10%. You had $500 in each. Overall you…', array['Lost $100', 'Are about even', 'Made $100'], 1, 'You lost $50 on one and gained $50 on the other. That is spreading at work.', null),
  ('m8-q24', 'm8', 24, 3, 'Rebalancing once a year, not every day, mostly helps by…', array['Keeping trading costs and fuss low', 'Making fees go away', 'Guessing the market'], 0, 'Small daily moves don''t matter much. Trading each time would cost more than it helps.', null),
  ('m8-q25', 'm8', 25, 3, 'Which risk can''t be removed by owning many companies?', array['One factory closing', 'The whole market falling', 'One company''s boss leaving'], 1, 'Problems at one company get spread thin. A fall in the whole market reaches nearly everything.', null),
  ('m9-q11', 'm9', 11, 1, 'More people want to buy a share than sell it. The price will usually…', array['Fall', 'Freeze', 'Rise'], 2, 'Buyers have to offer more to get it, so the price goes up.', null),
  ('m9-q12', 'm9', 12, 1, 'A company makes much less money than people expected. Its share price often…', array['Falls', 'Rises', 'Doesn''t exist any more'], 0, 'Prices are built on what people expect. Bad surprises usually push them down.', null),
  ('m9-q13', 'm9', 13, 1, 'Share prices each day are best described as…', array['The same as yesterday', 'Bumpy and hard to predict', 'A straight line up'], 1, 'Day to day moves have many causes. Longer periods tell you more.', null),
  ('m9-q14', 'm9', 14, 1, 'A ''recovery'' is when prices…', array['Climb back after a fall', 'Stop being shown', 'Fall for the first time'], 0, 'It can take months or years, and not every single company recovers.', null),
  ('m9-q15', 'm9', 15, 1, 'Which is a calm thing to do in a dip?', array['Look at your plan and why you started', 'Borrow to buy lots more', 'Sell because others are'], 0, 'A plan made on a calm day is a better guide than how a bad day feels.', null),
  ('m9-q16', 'm9', 16, 2, 'You invest $50 each month. The price goes $10, $5, $10. How many units do you have?', array['20', '25', '15'], 0, '5 + 10 + 5 = 20 units. The cheap month bought twice as many.', null),
  ('m9-q17', 'm9', 17, 2, 'Good news is announced, but the share price falls. How can that be?', array['People had expected even better news', 'The exchange made a mistake', 'News never matters'], 0, 'Prices already include what people expect. The news is compared with that.', null),
  ('m9-q18', 'm9', 18, 2, 'The Reserve Bank''s cash rate mostly affects…', array['The price of every shop item directly', 'What banks charge and pay in interest', 'Which shares you may buy'], 1, 'It flows on to loans and savings, and then to spending and share prices.', 'https://www.rba.gov.au/education/resources/explainers/what-is-monetary-policy.html'),
  ('m9-q19', 'm9', 19, 2, 'Someone who sells after every fall and buys after every rise usually ends up…', array['With no fees', 'Buying low and selling high', 'Buying high and selling low'], 2, 'It feels safe but does the opposite of what works.', null),
  ('m9-q20', 'm9', 20, 2, 'Dollar-cost averaging means investing the same amount regularly. It doesn''t…', array['Guarantee a profit', 'Work with small amounts', 'Spread out when you buy'], 0, 'It takes away the need to guess the day. If prices keep falling, you can still lose.', null),
  ('m9-q21', 'm9', 21, 2, 'A chart shows one week. To see if a fund suits you for ten years, look at…', array['A much longer time', 'The highest day', 'Only today'], 0, 'One week can look scary or exciting and mean very little.', null),
  ('m9-q22', 'm9', 22, 3, 'In past years, missing just the few best days in the market has often…', array['Made no difference', 'Cut long-term returns a lot', 'Doubled returns'], 1, 'Big rises often come close to big falls, so people who jump out often miss both. Nobody can reliably pick which day is which.', null),
  ('m9-q23', 'm9', 23, 3, 'A bond (a loan to a government or company) pays 3%. New bonds now pay 5%. The old bond''s price will probably…', array['Rise', 'Double', 'Fall'], 2, 'Few people would pay full price for 3% when they can get 5%, so the old one gets cheaper.', null),
  ('m9-q24', 'm9', 24, 3, 'Your fund is down 15% and you don''t need the money for ten years. The fall so far is…', array['A fee', 'Money you have already lost for good', 'A loss on paper, which may or may not recover'], 2, 'It becomes final only if you sell. Recovery is common for broad funds, but not promised.', null),
  ('m9-q25', 'm9', 25, 3, 'A made-up market is worth $2,500 billion. News says it ''lost $50 billion today''. That is…', array['20% of its value', '2% of its value', '50% of its value'], 1, 'Big dollar numbers sound scary. Turning them into a percentage shows how big the move really is.', null),
  ('m10-q11', 'm10', 11, 1, 'A friend made money on a crypto coin and says you should buy too. A good first step is…', array['Look up what it is and what could go wrong', 'Buy before it''s too late', 'Borrow so you can buy more'], 0, 'One person''s win tells you little. People who lost money talk about it less.', null),
  ('m10-q12', 'm10', 12, 1, '''Only 10 minutes left!'' on a money offer is there to…', array['Stop you from thinking', 'Help you save time', 'Keep the price fair'], 0, 'Pressure is a selling trick. A good choice today is still good tomorrow.', null),
  ('m10-q13', 'm10', 13, 1, 'Which feeling is a good sign to wait before deciding?', array['Panic', 'Being calm', 'Being well rested'], 0, 'Strong feelings make risky choices look sensible. Waiting a day costs little.', null),
  ('m10-q14', 'm10', 14, 1, 'An ad says ''Our members made 40% last month!'' What is missing?', array['A louder voice', 'How many lost money', 'The members'' star signs'], 1, 'Ads show winners. Without the losers, the number means little.', null),
  ('m10-q15', 'm10', 15, 1, 'Writing down why you made a choice helps you…', array['Learn from it later', 'Avoid paying tax', 'Make it right'], 0, 'Memory changes the story. Notes show what you really thought.', null),
  ('m10-q16', 'm10', 16, 2, 'You only read posts that agree with you about a share. This is…', array['Compound interest', 'Diversification', 'Confirmation bias'], 2, 'We all like being right. Looking for the best reason you could be wrong is a good habit.', null),
  ('m10-q17', 'm10', 17, 2, 'You''ve spent $60 on a game you don''t enjoy, so you keep paying for extras. This is…', array['A smart investment', 'The sunk cost trap', 'A budget'], 1, 'The $60 is gone either way. Ask only whether the next dollar is worth it.', null),
  ('m10-q18', 'm10', 18, 2, 'A person online gives money tips and gets paid by the product. They should…', array['Promise you a profit', 'Say so clearly', 'Keep it secret'], 1, 'When someone earns from your choice, their advice isn''t neutral. Look for who pays them.', 'https://moneysmart.gov.au/online-safety/what-is-a-finfluencer'),
  ('m10-q19', 'm10', 19, 2, 'To give financial product advice in Australia, a person or business usually needs…', array['A financial services licence', 'A lot of followers', 'A university hat'], 0, 'You can check licences for free on Moneysmart or ASIC''s website.', 'https://moneysmart.gov.au/online-safety/what-is-a-finfluencer'),
  ('m10-q20', 'm10', 20, 2, 'An app sends confetti each time someone trades. This could make people…', array['Read more documents', 'Trade more often than is good for them', 'Pay fewer fees'], 1, 'Good design can push you. Noticing the push is half the job.', null),
  ('m10-q21', 'm10', 21, 2, 'A famous person in a video says to buy a crypto coin. What could be true?', array['It must be legal', 'The video is fake', 'Famous people can''t be wrong'], 1, 'Scammers use AI to copy faces and voices. Being famous isn''t being qualified either.', null),
  ('m10-q22', 'm10', 22, 3, 'A fair coin lands on heads three times in a row. The chance the next is heads is…', array['Almost zero', 'Almost certain', 'One half'], 2, 'The coin has no memory. We see patterns in luck, and in share prices too.', null),
  ('m10-q23', 'm10', 23, 3, 'People feel a $50 loss more strongly than a $50 gain. This can lead them to…', array['Always buy the best fund', 'Sell in a fall just to stop the feeling', 'Forget about their money'], 1, 'This is called loss aversion. Knowing about it helps you wait.', null),
  ('m10-q24', 'm10', 24, 3, 'You ask an AI chatbot which fund to buy. The best way to use its answer is…', array['Trust it, because computers don''t make mistakes', 'Check the facts at the source; it can be wrong', 'Send it your bank login'], 1, 'Chatbots can sound sure and be wrong, and they don''t know your life. Never share logins.', null),
  ('m10-q25', 'm10', 25, 3, 'A share fell from $20 to $10. Someone says ''it''s cheap, it was $20!'' The mistake is…', array['Shares can''t halve', '$10 is always too much', 'The old price doesn''t tell you what it''s worth now'], 2, 'Sticking to the first number you saw is called anchoring. The business may have changed.', null),
  ('m11-q11', 'm11', 11, 1, 'A fund''s fee of 0.5% a year means for each $100 you pay about…', array['50 cents a day', '50 cents a year', '$5 a year'], 1, '0.5% of $100 is 50 cents. The fee is spread over the year.', null),
  ('m11-q12', 'm11', 12, 1, 'How are most fund fees paid?', array['Taken out of the fund a little at a time', 'By a bill in the mail', 'In cash at a bank'], 0, 'You won''t get a bill. It comes off the fund''s value, so it is easy to miss.', null),
  ('m11-q13', 'm11', 13, 1, 'Which costs less a year on $500?', array['A 0.2% fee', 'A $6 fee', 'A 1% fee'], 0, '0.2% is $1, 1% is $5. Turn each into dollars to compare.', null),
  ('m11-q14', 'm11', 14, 1, 'Lower fees leave you with…', array['More of what your investment earns', 'More risk', 'A bigger tax bill'], 0, 'A fee comes out whatever happens, so less fee means more stays with you.', null),
  ('m11-q15', 'm11', 15, 1, 'Which question about fees is worth asking first?', array['What will this cost me in dollars each year?', 'Is the fee a round number?', 'Does the fee sound fancy?'], 0, 'Dollars are easier to judge than small percentages.', null),
  ('m11-q16', 'm11', 16, 2, 'A $5 fee to buy $50 of units is what share of your money?', array['1%', '5%', '10%'], 2, '$5 ÷ $50 = 10%. Flat fees hurt small amounts the most.', null),
  ('m11-q17', 'm11', 17, 2, 'The same $5 fee on $500 is…', array['1%', '10%', '5%'], 0, '$5 ÷ $500 = 1%. This is one reason people group small amounts together.', null),
  ('m11-q18', 'm11', 18, 2, 'A fund earned 7% before a 1% fee. You got about…', array['6%', '7%', '8%'], 0, 'The fee comes off the return: 7% − 1% = 6%.', null),
  ('m11-q19', 'm11', 19, 2, 'The buying price is $10.02 and the selling price is $9.98. The spread is…', array['4 cents', '$20', '2 cents'], 0, '$10.02 − $9.98 = $0.04. You pay it by buying a bit higher and selling a bit lower.', null),
  ('m11-q20', 'm11', 20, 2, 'Making a profit when you sell an investment can mean…', array['You get the fees back', 'You must sell the rest', 'You have tax to think about'], 2, 'A profit from selling is called a capital gain and is usually part of a tax return.', 'https://moneysmart.gov.au/how-to-invest/investing-and-tax'),
  ('m11-q21', 'm11', 21, 2, 'An account that''s ''free'' to trade on…', array['Is always run by the government', 'May earn money from you in other ways', 'Has no costs at all'], 1, 'Look for the spread, currency fees or monthly charges. Somebody pays for the service.', null),
  ('m11-q22', 'm11', 22, 3, '$10,000 for 10 years: fund A charges 0.1% and fund B 1.1%. Roughly how much more does B cost, before growth?', array['$100', '$1,000', '$10'], 1, 'The gap is 1% a year, about $100, for 10 years. Growth lost on that money makes it more.', null),
  ('m11-q23', 'm11', 23, 3, 'A fund charges more and has done better for one year. You should…', array['Switch straight away', 'Look at many years and what it holds', 'Ignore the fee from now on'], 1, 'One good year can be luck. The higher fee is charged every year.', null),
  ('m11-q24', 'm11', 24, 3, 'Someone makes 20 trades in a year. Each trade costs $5. What do they pay in trading fees?', array['$5', '$20', '$100'], 2, '20 × $5 = $100, plus the spread each time. Holding costs far less.', null),
  ('m11-q25', 'm11', 25, 3, 'Changing money into another currency to buy overseas shares can add…', array['An Australian dividend', 'A currency fee', 'A free unit'], 1, 'It is often a percentage and easy to overlook. Check it with the other costs.', null),
  ('m12-q11', 'm12', 11, 1, 'Who does the money in your super account belong to?', array['The bank next door', 'Your boss', 'You'], 2, 'It is your money, looked after by the fund until you can use it.', null),
  ('m12-q12', 'm12', 12, 1, 'Super is paid…', array['On top of or as part of your pay package, by your employer', 'Only to people over 60', 'By your school'], 0, 'It goes from the employer to your super fund, not into your bank account.', null),
  ('m12-q13', 'm12', 13, 1, 'The main reason super is locked away is so that it''s there…', array['For your next holiday', 'To pay the fund''s staff', 'When you stop working'], 2, 'It is meant to give you money to live on when you are older.', null),
  ('m12-q14', 'm12', 14, 1, 'You earn $1,000 in wages at 18. At 12%, the super paid is…', array['$120', '$1,200', '$12'], 0, '12% of $1,000 is $120.', 'https://moneysmart.gov.au/how-super-works/superannuation-explained'),
  ('m12-q15', 'm12', 15, 1, 'Which can you usually choose?', array['Whether prices rise', 'The age everyone retires', 'Which super fund your money goes to'], 2, 'Most workers can choose their fund. If you don''t, your employer picks one or uses the one you already have.', 'https://moneysmart.gov.au/how-super-works/superannuation-explained'),
  ('m12-q16', 'm12', 16, 2, 'At what age can most people get their super if they have stopped working?', array['60', '18', '45'], 0, 'From 60 if you retire or leave a job, and from 65 even if you are still working.', 'https://moneysmart.gov.au/how-super-works/superannuation-explained'),
  ('m12-q17', 'm12', 17, 2, 'You start a new job and already have a super account. To avoid extra fees you can…', array['Open one for each job', 'Give the new employer your existing fund''s details', 'Close it and take the cash'], 1, 'Keeping one account means one set of fees. You can''t take the cash out early.', null),
  ('m12-q18', 'm12', 18, 2, 'Where can you find super accounts you''ve forgotten?', array['At the post office', 'Through the ATO in myGov', 'On a job website'], 1, 'The ATO can show all your accounts, including lost ones, for free.', null),
  ('m12-q19', 'm12', 19, 2, 'A text offers to ''unlock your super early'' for a fee. It is…', array['A normal service', 'Probably illegal, and a scam', 'A government reward'], 1, 'Early access is allowed only in a few serious cases, and applying is free.', null),
  ('m12-q20', 'm12', 20, 2, 'A 17-year-old works 12 hours a week at a shop. Must the employer pay super?', array['Yes, always', 'Only if they ask on a Friday', 'No, not by law, under 18 and under 30 hours'], 2, 'Under 18, the rule starts at more than 30 hours in a week. Some employers pay it anyway.', 'https://moneysmart.gov.au/how-super-works/superannuation-explained'),
  ('m12-q21', 'm12', 21, 2, 'Why do many super funds hold more shares for young workers?', array['They have decades to ride out falls', 'The law says so', 'Shares are safer for young people'], 0, 'More time means more chance to recover. Many funds slowly add steadier investments with age.', null),
  ('m12-q22', 'm12', 22, 3, 'You''re not sure your boss is paying your super. How can you check?', array['Look at your super fund or myGov, not only the payslip', 'Wait until you''re 60', 'Ask a friend at work'], 0, 'A payslip can show super that was never paid. The fund''s record shows what arrived.', null),
  ('m12-q23', 'm12', 23, 3, 'Two people get the same pay. One''s super grew 6% a year and one''s 7%, over 40 years. The gap at the end is…', array['Large, because it compounds', 'Always 1% of the balance', 'Zero, because the pay was the same'], 0, 'A small yearly difference builds on itself for 40 years. That is why fees matter in super too.', null),
  ('m12-q24', 'm12', 24, 3, 'Adding a little extra to super early in life…', array['Has the longest time to grow, but is locked away', 'Is always better than having savings', 'Can be taken out next year'], 0, 'It is a trade: more time to grow against not being able to use it for decades.', null),
  ('m12-q25', 'm12', 25, 3, 'For most full-time workers, money their employer pays into super is taxed…', array['At a lower rate than their wages', 'Twice as much as their wages', 'At a higher rate than their wages'], 0, 'Lower tax is one reason super can grow well. The rules can change, so check the ATO.', null);
insert into public.questions (id, module_id, sort_order, level, prompt, options) select id, module_id, sort_order, level, prompt, options from new_q;
insert into public.question_answers (question_id, correct_index, why, source) select id, correct, why, source from new_q;
update public.question_answers set checked_on = date '2026-12-25';
drop table new_q;

-- What the new questions ask is on the lesson's cards first.
update public.modules set key_points = key_points || array['Some costs are fixed, like a phone plan. Others change from month to month, like eating out.', 'A sale only saves you money if you were going to buy it anyway.', 'Choosing one thing means giving up another. That is called opportunity cost.'] where id = 'm1';
update public.modules set key_points = key_points || array['The Reserve Bank aims to keep inflation between 2% and 3%.', 'Bank deposits are protected up to $250,000 for each person at each bank, by the Financial Claims Scheme.', 'A term deposit holds your money for a set time. Taking it out early can cost you some interest.'] where id = 'm2';
update public.modules set key_points = key_points || array['Gross pay is before tax. Net pay is what you take home.', 'You must get a payslip within one working day of pay day.', 'Residents pay no income tax on the first $18,200 they earn in a year.'] where id = 'm3';
update public.modules set key_points = key_points || array['Your bank never needs your password or a two-step code. Hang up and call the number on your card.', 'If you''re scammed, tell your bank first, then report it to Scamwatch.', 'Letting someone move money through your account can be a crime called money muling.'] where id = 'm4';
update public.modules set key_points = key_points || array['Your total return is the change in value plus any income paid to you.', 'A 20% fall needs more than a 20% rise to get back to the start.', 'Keep money you need soon in the bank, not in investments.'] where id = 'm5';
update public.modules set key_points = key_points || array['A trade on the ASX is settled two business days after you make it.', 'Funds pass on income they receive. This is called a distribution.', 'A fund of overseas shares also moves with the Australian dollar.'] where id = 'm6';
update public.modules set key_points = key_points || array['Volatile means the value swings a lot, up and down.', 'Other risks are inflation, and liquidity: how hard it is to sell something quickly at a fair price.', 'Borrowing to invest makes both gains and losses bigger.'] where id = 'm7';
update public.modules set key_points = key_points || array['A sector is a group of similar businesses, like health or energy.', 'Australia is only a small part of the world''s share market.', 'Spreading out can''t remove the risk of the whole market falling.'] where id = 'm8';
update public.modules set key_points = key_points || array['When more people want to buy than sell, the price usually rises.', 'Prices already include what people expect, so good news can still be followed by a fall.', 'A fall is only final if you sell. Recovery is common for broad funds, but never promised.'] where id = 'm9';
update public.modules set key_points = key_points || array['We all look for facts that agree with us. This is called confirmation bias.', 'Money already spent is gone. Ask only whether the next dollar is worth it.', 'People who recommend financial products in Australia usually need a licence. Check who pays them.'] where id = 'm10';
update public.modules set key_points = key_points || array['Turn fees into dollars: 0.5% a year is 50 cents for each $100.', 'A flat fee hurts a small amount most: $5 on $50 is 10%.', 'The spread is the gap between the buying price and the selling price.'] where id = 'm11';
update public.modules set key_points = key_points || array['You can usually choose your own super fund, and keep it when you change jobs.', 'Offers to unlock your super early for a fee are usually scams.', 'Your fund or myGov shows whether your employer has really paid your super.'] where id = 'm12';

-- One question for the family after each lesson.
alter table public.modules add column talk text;
update public.modules set talk = 'What is one thing you both bought this month that was a want? Would you buy it again?' where id = 'm1';
update public.modules set talk = 'What are you each saving for right now, and how long will it take?' where id = 'm2';
update public.modules set talk = 'What was your first job, and what surprised you about your first pay?' where id = 'm3';
update public.modules set talk = 'Has anyone in the family had a strange message about money? What gave it away?' where id = 'm4';
update public.modules set talk = 'What does our family own that might grow in value, and what won''t?' where id = 'm5';
update public.modules set talk = 'Pick a company you both use every day. How does it make its money?' where id = 'm6';
update public.modules set talk = 'How would you each feel if the plan fell by a fifth? What would we do?' where id = 'm7';
update public.modules set talk = 'Where in our lives do we keep all our eggs in one basket?' where id = 'm8';
update public.modules set talk = 'Can you remember a time when prices fell and everyone worried? What happened next?' where id = 'm9';
update public.modules set talk = 'What is the best money ad you''ve seen this week, and what was it trying to make you feel?' where id = 'm10';
update public.modules set talk = 'Look at one bill together. Which part is the fee?' where id = 'm11';
update public.modules set talk = 'Do you know which super fund you''re with? Could we look at a statement together?' where id = 'm12';

-- ------------------------------------------------------------------ attempts held by the server
alter table private.quiz_runs add column questions text[];
create table private.quiz_seen (
  teen_id   uuid not null references public.teens (id) on delete cascade,
  module_id text not null references public.modules (id) on delete cascade,
  questions text[] not null,
  result    jsonb, -- what that attempt was told, so sending it twice answers the same
  primary key (teen_id, module_id)
);
create index quiz_seen_module on private.quiz_seen (module_id);
alter table private.quiz_seen enable row level security;
revoke all on private.quiz_seen from public, anon, authenticated;
comment on table private.quiz_seen is 'The ten questions of the last finished attempt, so a retake prefers others.';

-- Ten questions: four easy, four middle, two hard. Ones from the last attempt come only if needed.
create or replace function private.draw_quiz(p_teen uuid, p_module text)
returns text[] language sql volatile security definer set search_path = '' as $$
  select array_agg(id order by random()) from (
    select q.id, q.level, row_number() over (partition by q.level order by (q.id = any (coalesce((select s.questions from private.quiz_seen s where s.teen_id = p_teen and s.module_id = p_module), '{}'))), random()) n
      from public.questions q where q.module_id = p_module) x
   where n <= case level when 3 then 2 else 4 end
$$;
revoke all on function private.draw_quiz(uuid, text) from public, anon, authenticated;

-- The questions of an attempt. A quiz started before this change uses the lesson's first ten.
create or replace function private.run_questions(p_teen uuid, p_module text)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce((select r.questions from private.quiz_runs r where r.teen_id = p_teen and r.module_id = p_module),
                  (select array_agg(q.id order by q.sort_order) from public.questions q where q.module_id = p_module and q.sort_order <= 10))
$$;
revoke all on function private.run_questions(uuid, text) from public, anon, authenticated;

-- An attempt that has begun stays the same attempt until it is sent in, on any phone.
create or replace function public.start_quiz(p_module text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_teen uuid := private.require_teen();
  m record;
  r private.quiz_runs;
begin
  select * into m from private.check_module_open(v_teen, p_module);
  insert into private.quiz_runs (teen_id, module_id, questions) values (v_teen, p_module, private.draw_quiz(v_teen, p_module)) on conflict do nothing;
  select * into r from private.quiz_runs where teen_id = v_teen and module_id = p_module for update;
  if r.questions is null then
    r.questions := case when r.checked = '{}'::jsonb then private.draw_quiz(v_teen, p_module) else private.run_questions(v_teen, p_module) end;
    update private.quiz_runs set questions = r.questions where teen_id = v_teen and module_id = p_module;
  end if;
  return jsonb_build_object(
    'module_id', p_module,
    'questions', (
      select jsonb_agg(jsonb_build_object(
               'id', q.id,
               'prompt', q.prompt,
               'options', (select jsonb_agg(jsonb_build_object('i', o.ord - 1, 'text', o.txt) order by random())
                             from unnest(q.options) with ordinality as o(txt, ord)))
             order by x.ord)
        from unnest(r.questions) with ordinality x(id, ord) join public.questions q on q.id = x.id),
    -- What this attempt has already answered, with what the teen was told at the time.
    'checked', coalesce((
      select jsonb_object_agg(c.key, jsonb_build_object('answer', c.value::int, 'right', c.value::int = a.correct_index, 'why', a.why))
        from jsonb_each_text(r.checked) c join public.question_answers a on a.question_id = c.key where c.key = any (r.questions)), '{}'::jsonb));
end $$;

create or replace function public.check_answer(p_module text, p_question text, p_option integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_teen uuid := private.require_teen();
  m record;
  r private.quiz_runs;
  v_pick integer;
  v_right integer;
  v_why text;
  v_n integer;
  v_last text;
begin
  select * into m from private.check_module_open(v_teen, p_module);
  -- Another phone, or a sending whose answer never arrived, finished this attempt: the same answer again.
  if not exists (select 1 from private.quiz_runs x where x.teen_id = v_teen and x.module_id = p_module) then
    select t.answers ->> p_question into v_last from public.module_attempts t
     where t.teen_id = v_teen and t.module_id = p_module
       and exists (select 1 from private.quiz_seen s where s.teen_id = v_teen and s.module_id = p_module and p_question = any (s.questions))
     order by t.created_at desc limit 1;
    if v_last is not null then
      select a.correct_index, a.why into v_right, v_why from public.question_answers a where a.question_id = p_question;
      return jsonb_build_object('question', p_question, 'answer', v_last::int, 'right', v_last::int = v_right, 'why', v_why);
    end if;
  end if;
  -- A quiz saved on the phone before attempts were kept here gets its attempt now.
  insert into private.quiz_runs (teen_id, module_id) values (v_teen, p_module) on conflict do nothing;
  select * into r from private.quiz_runs where teen_id = v_teen and module_id = p_module for update;
  select a.correct_index, a.why, coalesce(array_length(q.options, 1), 0) into v_right, v_why, v_n
    from public.questions q join public.question_answers a on a.question_id = q.id
   where q.id = p_question and q.module_id = p_module and q.id = any (private.run_questions(v_teen, p_module));
  if v_right is null then raise exception 'That question is not in this quiz. Close it and open the quiz again.'; end if;
  if p_option is null or p_option < 0 or p_option >= v_n then raise exception 'Pick one of the answers.'; end if;
  if r.checked ? p_question then
    v_pick := (r.checked ->> p_question)::int;
  else
    v_pick := p_option;
    update private.quiz_runs set checked = checked || jsonb_build_object(p_question, p_option)
     where teen_id = v_teen and module_id = p_module;
  end if;
  return jsonb_build_object('question', p_question, 'answer', v_pick, 'right', v_pick = v_right, 'why', v_why);
end $$;

-- ------------------------------------------------------------------ credits per lesson: 3, 5 or 10
alter table public.families add column lesson_credits smallint not null default 3 check (lesson_credits in (3, 5, 10));
alter table public.module_progress add column credits smallint; -- what this pass was worth when it happened
update public.module_progress p set credits = m.credits from public.modules m where m.id = p.module_id and p.passed_at is not null;
comment on column public.families.lesson_credits is 'Credits for the first pass of a lesson. Set by set_lesson_credits; changes apply to later passes only.';

create or replace function private.check_module_open(p_teen uuid, p_module text, out id text, out title text, out credits smallint, out family_id uuid)
language plpgsql stable set search_path = '' as $$
declare
  v_unlock smallint;
  v_level smallint;
begin
  select m.id, m.title, f.lesson_credits, t.unlock_level, te.unlocked_level, te.family_id
    into id, title, credits, v_unlock, v_level, family_id
    from public.modules m
    join public.topics t on t.id = m.topic_id
    join public.teens te on te.id = p_teen
    join public.families f on f.id = te.family_id
   where m.id = p_module;
  if not found then raise exception 'That module was not found.'; end if;
  if v_unlock > v_level then
    raise exception 'This topic is locked. It unlocks at milestone %.', v_unlock using errcode = '42501';
  end if;
end $$;

create or replace function public.set_lesson_credits(p_credits integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); v_was smallint;
begin
  if p_credits is null or p_credits not in (3, 5, 10) then raise exception 'Choose 3, 5 or 10 credits.'; end if;
  select lesson_credits into v_was from public.families where id = v_family for update;
  if v_was <> p_credits then
    update public.families set lesson_credits = p_credits where id = v_family;
    perform private.audit(v_family, 'lesson_credits_amount', null, jsonb_build_object('from', v_was, 'to', p_credits));
  end if;
  return jsonb_build_object('ok', true, 'lesson_credits', p_credits);
end $$;
revoke all on function public.set_lesson_credits(integer) from public, anon;
grant execute on function public.set_lesson_credits(integer) to authenticated;
insert into private.pin_guarded_calls (path) values ('/rpc/set_lesson_credits');

create or replace function public.submit_quiz(p_module text, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_teen uuid := private.require_teen();
  m record;
  p record;
  v_auto boolean;
  v_ids text[];
  v_score integer := 0;
  v_total integer;
  v_answered integer;
  v_passed boolean;
  v_first boolean := false;
  v_status text;
  v_results jsonb;
begin
  select * into m from private.check_module_open(v_teen, p_module);
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Answers are missing.';
  end if;
  -- One sending at a time for a teen's lesson, so a second tap waits and gets the first one's answer.
  perform pg_advisory_xact_lock(hashtextextended('quiz:' || v_teen || p_module, 0));
  if not exists (select 1 from private.quiz_runs r where r.teen_id = v_teen and r.module_id = p_module) then
    select s.result into v_results from private.quiz_seen s
     where s.teen_id = v_teen and s.module_id = p_module and p_answers ?& s.questions;
    if v_results is not null then return v_results; end if;
    raise exception 'This quiz was already finished. Open the lesson to start a new one.' using hint = 'quiz_over';
  end if;
  v_ids := private.run_questions(v_teen, p_module);
  -- The first answer to each question is the one that counts, whatever the phone sends.
  p_answers := p_answers || coalesce((select r.checked from private.quiz_runs r where r.teen_id = v_teen and r.module_id = p_module), '{}'::jsonb);
  select count(*), count(*) filter (where jsonb_typeof(p_answers -> q) = 'number') into v_total, v_answered from unnest(v_ids) q;
  if v_answered < v_total then
    raise exception 'Answer all % questions before submitting.', v_total;
  end if;
  p_answers := (select jsonb_object_agg(q, p_answers -> q) from unnest(v_ids) q);
  delete from private.quiz_runs where teen_id = v_teen and module_id = p_module;
  insert into private.quiz_seen (teen_id, module_id, questions) values (v_teen, p_module, v_ids)
  on conflict (teen_id, module_id) do update set questions = excluded.questions;

  select count(*) filter (where (p_answers ->> a.question_id)::numeric = a.correct_index)
    into v_score from public.question_answers a where a.question_id = any (v_ids);
  v_passed := v_score >= 8;

  insert into public.module_attempts (teen_id, module_id, score, answers)
  values (v_teen, p_module, v_score, p_answers);

  -- One progress row per teen and module, locked so a double-submit can't pay twice.
  insert into public.module_progress (teen_id, module_id) values (v_teen, p_module)
  on conflict (teen_id, module_id) do nothing;
  select * into p from public.module_progress where teen_id = v_teen and module_id = p_module for update;
  select module_auto_credit into v_auto from public.families where id = m.family_id;

  v_status := p.credit_status;
  if v_passed and p.passed_at is null then
    v_first := true;
    if v_auto then
      insert into public.credit_ledger (teen_id, change, reason, source_type, source_id)
      values (v_teen, m.credits, 'Module: ' || m.title, 'module', p.id)
      on conflict do nothing;
      v_status := 'given';
      insert into public.audit_log (family_id, actor, action, amount, details)
      values (m.family_id, v_teen, 'module_credit_auto', m.credits,
              jsonb_build_object('teen_id', v_teen, 'module_id', p_module, 'title', m.title, 'score', v_score));
    else
      v_status := 'pending';
      insert into public.audit_log (family_id, actor, action, amount, details)
      values (m.family_id, v_teen, 'module_passed_pending', 0,
              jsonb_build_object('teen_id', v_teen, 'module_id', p_module, 'title', m.title, 'score', v_score));
    end if;
  elsif v_passed and p.credit_status = 'not_yet' then
    v_status := 'pending'; -- passed again after a "Not yet": back to the parent
  end if;

  update public.module_progress
     set attempts = attempts + 1,
         best_score = greatest(best_score, v_score),
         last_score = v_score,
         passed_at = case when v_passed and passed_at is null then now() else passed_at end,
         credits = case when v_first then m.credits else credits end,
         credit_status = v_status,
         credit_reason = case when v_status = 'pending' and credit_status = 'not_yet' then null else credit_reason end,
         updated_at = now()
   where teen_id = v_teen and module_id = p_module;

  -- Per question: right or not. The correct answer is only shown on a pass (as v6).
  select jsonb_agg(jsonb_build_object(
           'id', q.id,
           'prompt', q.prompt,
           'your_answer', q.options[(p_answers ->> q.id)::numeric::int + 1],
           'right', (p_answers ->> q.id)::numeric = a.correct_index,
           'correct_answer', case when v_passed then q.options[a.correct_index + 1] end)
         order by x.ord)
    into v_results
    from unnest(v_ids) with ordinality x(id, ord) join public.questions q on q.id = x.id join public.question_answers a on a.question_id = q.id;

  v_results := jsonb_build_object(
    'score', v_score, 'out_of', v_total, 'passed', v_passed, 'first_pass', v_first,
    'credit_status', v_status, 'credits', case when v_first and v_auto then m.credits else 0 end,
    'results', v_results);
  update private.quiz_seen set result = v_results where teen_id = v_teen and module_id = p_module;
  return v_results;
end $$;

-- The parent's yes gives what the pass was worth on the day.
do $do$
declare src text := pg_get_functiondef('public.decide_module_credit(uuid, text, text, text)'::regprocedure);
        old text := 'select title, credits into v_title, v_credits from public.modules where id = p_module;';
begin
  if position(old in src) = 0 then raise exception 'decide_module_credit anchor not found'; end if;
  execute replace(src, old, 'select title, coalesce(p.credits, credits) into v_title, v_credits from public.modules where id = p_module;');
end $do$;

-- ------------------------------------------------------------------ the teen's own goal and a plainer home
alter table public.teens add column goal text check (char_length(goal) <= 40);
alter table public.teens add column simple_home boolean not null default false;
alter table public.families add column show_side_by_side boolean not null default false;
comment on column public.teens.goal is 'A few words on the garden sign. No amounts, no contact details, checked words. The parent can see and remove it.';

-- Short, kind and with nothing that finds a person. Letters swapped for numbers are read as letters.
create or replace function private.sign_words(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare v text := private.clean_text(p, 200); f text;
begin
  if v is null then return null; end if;
  if char_length(v) > 40 then raise exception 'Keep it to 40 letters.'; end if;
  if v ~ '[$€£]' or v ~* '\m(dollars?|bucks|aud)\M' then raise exception 'Leave out amounts of money. Say what it is for.'; end if;
  if length(regexp_replace(v, '\D', '', 'g')) > 4 or v ~* '(@|https?:|www\.|\.com)' then raise exception 'Leave out phone numbers and links. This sign is just for a few words.'; end if;
  if v ~ '[<>{}\[\]\\]' then raise exception 'Use letters, numbers and simple punctuation.'; end if;
  f := regexp_replace(translate(lower(v), '013457@!|', 'oieasta' || 'il'), '[^a-z ]', '', 'g');
  if f ~ '(fuck|shit|cunt|bitch|bastard|wank|nigg|faggot|retard|slut|whore|penis|vagina|porn|kill (my|your|him|her)|suicid)' or f ~ '\m(ass|arse|arsehole|asshole|dick|cock|fag|rape|rapist|tits|boobs|sex|sexy|nazi|kys|die)\M' then
    raise exception 'Pick different words for your sign.';
  end if;
  return v;
end $$;
revoke all on function private.sign_words(text) from public, anon, authenticated;

create or replace function public.set_my_goal(p_text text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not private.is_teen() then raise exception 'Only the teen can write this sign.' using errcode = '42501'; end if;
  v := private.sign_words(p_text);
  update public.teens set goal = v where id = auth.uid();
  return v;
end $$;
create or replace function public.remove_goal(p_teen uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  update public.teens set goal = null where id = p_teen and family_id = v_family and goal is not null;
  if found then perform private.audit(v_family, 'goal_removed', null, jsonb_build_object('teen_id', p_teen)); end if;
end $$;
create or replace function public.set_simple_home(p_on boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_teen() then raise exception 'Only the teen can choose this.' using errcode = '42501'; end if;
  if p_on and (select age_band from public.teens where id = auth.uid()) < 16 then raise exception 'The simpler view is for ages 16 and up.'; end if;
  update public.teens set simple_home = coalesce(p_on, false) where id = auth.uid();
  return coalesce(p_on, false);
end $$;
revoke all on function public.set_my_goal(text), public.remove_goal(uuid), public.set_simple_home(boolean) from public, anon;
grant execute on function public.set_my_goal(text), public.remove_goal(uuid), public.set_simple_home(boolean) to authenticated;

-- A parent with several teens sees totals side by side only after choosing to.
grant update (show_side_by_side) on public.families to authenticated;
create or replace function private.audit_side_by_side()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.audit(new.id, 'side_by_side_setting', null, jsonb_build_object('on', new.show_side_by_side));
  return null;
end $$;
create trigger families_side_by_side after update of show_side_by_side on public.families for each row
  when (new.show_side_by_side is distinct from old.show_side_by_side) execute function private.audit_side_by_side();

-- The phone's first load carries the new choices.
do $do$
declare src text := pg_get_functiondef('public.family_snapshot()'::regprocedure);
        a text := '''module_auto_credit'', (select module_auto_credit from public.families limit 1),';
        b text := '''unlocked_level'', t.unlocked_level,';
        c text := '''credit_status'', p.credit_status,';
begin
  if position(a in src) = 0 or position(b in src) = 0 or position(c in src) = 0 then raise exception 'family_snapshot anchor not found'; end if;
  src := replace(src, a, a || ' ''lesson_credits'', (select lesson_credits from public.families limit 1), ''show_side_by_side'', (select show_side_by_side from public.families limit 1),');
  src := replace(src, b, b || ' ''goal'', t.goal, ''simple_home'', t.simple_home,');
  execute replace(src, c, c || ' ''credits'', p.credits,');
  src := pg_get_functiondef('public.reference_data()'::regprocedure);
  a := '''credits'', m.credits)';
  if position(a in src) = 0 then raise exception 'reference_data anchor not found'; end if;
  execute replace(src, a, '''credits'', m.credits, ''talk'', m.talk)');
end $do$;

-- ------------------------------------------------------------------ the owner edits fund details
create table private.fund_history (
  id      bigint generated always as identity primary key,
  code    text not null references public.etfs (code),
  at      timestamptz not null default now(),
  by_user uuid,
  was     jsonb not null,
  now     jsonb not null,
  note    text not null
);
create index fund_history_code on private.fund_history (code, at desc);
alter table private.fund_history enable row level security;
revoke all on private.fund_history from public, anon, authenticated;
grant select on private.fund_history to service_role;

create or replace function public.owner_funds()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner();
  return jsonb_build_object(
    'funds', (select jsonb_agg(to_jsonb(e) || jsonb_build_object('holders', (select count(distinct o.teen_id) from public.order_lines l join public.orders o on o.id = l.order_id where l.etf_code = e.code and o.status = 'filled')) order by e.code) from public.etfs e),
    'categories', (select jsonb_agg(jsonb_build_object('code', c.code, 'title', c.title) order by c.sort_order) from public.etf_categories c),
    'history', coalesce((select jsonb_agg(to_jsonb(h) - 'by_user' order by h.at desc) from (select * from private.fund_history order by at desc limit 50) h), '[]'::jsonb));
end $$;

-- p_look = true shows what would change and saves nothing.
create or replace function public.owner_fund_save(p_code text, p_change jsonb, p_note text, p_look boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.etfs; n public.etfs; v_was jsonb; v_now jsonb; k text; v_docs boolean := coalesce((p_change ->> 'new_documents')::boolean, false);
begin
  perform private.require_owner();
  select * into e from public.etfs where code = p_code for update;
  if not found then raise exception 'Not found.'; end if;
  for k in select jsonb_object_keys(p_change) loop
    if k not in ('name', 'short_name', 'category', 'fee', 'risk', 'description', 'status', 'status_note', 'new_documents') then raise exception 'That can''t be changed here: %', k; end if;
  end loop;
  n := jsonb_populate_record(e, p_change - 'new_documents');
  n.name := private.clean_text(n.name, 80); n.short_name := private.clean_text(n.short_name, 40);
  n.description := private.clean_text(n.description, 400); n.status_note := private.clean_text(n.status_note, 200);
  if n.name is null or n.short_name is null or n.description is null then raise exception 'Name, short name and description can''t be empty.'; end if;
  if n.fee is null or n.fee < 0 or n.fee > 3 then raise exception 'The yearly fee must be between 0 and 3 per cent.'; end if;
  if not exists (select 1 from public.etf_categories where code = n.category) then raise exception 'Choose a category from the list.'; end if;
  if v_docs then n.documents_version := e.documents_version + 1; end if;
  select coalesce(jsonb_object_agg(a.key, a.value), '{}'), coalesce(jsonb_object_agg(a.key, b.value), '{}') into v_was, v_now
    from jsonb_each(to_jsonb(e)) a join jsonb_each(to_jsonb(n)) b using (key) where a.value is distinct from b.value and a.key <> 'updated_at';
  if v_now = '{}'::jsonb then raise exception 'Nothing would change.'; end if;
  if not p_look then
    if char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Write why, for the history.'; end if;
    update public.etfs set name = n.name, short_name = n.short_name, category = n.category, fee = n.fee, risk = n.risk, description = n.description,
           status = n.status, status_note = n.status_note, documents_version = n.documents_version, updated_at = now() where code = e.code;
    insert into private.fund_history (code, by_user, was, now, note) values (e.code, auth.uid(), v_was, v_now, private.clean_text(p_note, 300));
    perform private.owner_did('fund_saved', jsonb_build_object('code', e.code, 'changed', (select jsonb_agg(x) from jsonb_object_keys(v_now) x)));
  end if;
  return jsonb_build_object('saved', not p_look, 'was', v_was, 'now', v_now);
end $$;
revoke all on function public.owner_funds(), public.owner_fund_save(text, jsonb, text, boolean) from public, anon;
grant execute on function public.owner_funds(), public.owner_fund_save(text, jsonb, text, boolean) to authenticated;

insert into private.action_words (action, words) values
  ('lesson_credits_amount', 'Changed the credits for a lesson'),
  ('goal_removed', 'Took down a goal from the garden sign'),
  ('side_by_side_setting', 'Changed whether teens are shown side by side')
on conflict (action) do update set words = excluded.words;
