-- Stage 8 C11: instant feedback after each quiz answer.
-- Each question gets a one-line "why" (kept with the correct answers: never sent before the teen answers).
-- A quiz run remembers each checked answer, so an answer is locked once checked and submit_quiz grades
-- the checked answers (trying every option one by one can't raise the score).

alter table public.question_answers add column why text;

update public.question_answers a set why = v.why
  from (values
  ('m1-q01', 'You need lunch to get through the school day; the rest are nice to have.'),
  ('m1-q02', 'A budget plans all three: money coming in, money going out and money saved.'),
  ('m1-q03', '$120 ÷ $20 a month = 6 months.'),
  ('m1-q04', 'Small spends are easy to forget; writing them down shows the real picture.'),
  ('m1-q05', 'Saving first means it happens before the money gets spent on other things.'),
  ('m1-q06', 'You can live without a streaming subscription, so it''s a want.'),
  ('m1-q07', 'Spending more than comes in has to be covered by savings or borrowing.'),
  ('m1-q08', '$5 × 52 weeks = $260.'),
  ('m1-q09', 'An amount and a date turn a wish into a plan you can track.'),
  ('m1-q10', 'If you can get by without it, it''s probably a want, not a need.'),
  ('m2-q01', 'Banks pay interest because they can lend out the money you keep with them.'),
  ('m2-q02', '5% of $100 is $5, so you''d have about $105.'),
  ('m2-q03', 'Interest gets added to your balance, so next time it earns interest too.'),
  ('m2-q04', 'Money saved at 14 has 16 years to compound; at the same rate, more time means more growth.'),
  ('m2-q05', 'An emergency fund covers surprises so you don''t have to borrow.'),
  ('m2-q06', 'Bonus interest rewards habits like depositing each month and not withdrawing.'),
  ('m2-q07', 'If prices rise faster than your savings grow, each dollar buys a bit less.'),
  ('m2-q08', 'Inflation is the general rise in prices over time.'),
  ('m2-q09', 'A clear amount and date make it easy to know how much to save each week.'),
  ('m2-q10', 'The Financial Claims Scheme protects deposits up to a limit if a bank fails.'),
  ('m3-q01', 'Gross pay is the full amount before tax and other deductions.'),
  ('m3-q02', 'Net pay is what actually lands in your account.'),
  ('m3-q03', 'Super is money set aside now so you have income when you retire.'),
  ('m3-q04', 'Employers pay the super guarantee on top of your wages.'),
  ('m3-q05', 'Tax pays for shared services like schools, hospitals and roads.'),
  ('m3-q06', 'Your TFN links your income and tax to you in the tax system.'),
  ('m3-q07', 'Without a TFN, employers must take tax out at the highest rate.'),
  ('m3-q08', 'Many teens start with casual work, like at a shop or café.'),
  ('m3-q09', 'Payslips let you check your hours, pay rate, tax and super.'),
  ('m3-q10', '$15 × 8 hours = $120.'),
  ('m4-q01', 'A debit card takes money straight from your own account.'),
  ('m4-q02', 'A credit card is a loan; you have to pay it back, often with interest.'),
  ('m4-q03', 'You pay in parts, and missing a payment usually costs a fee.'),
  ('m4-q04', 'Banks never ask you to send them a code; contact them yourself using their official number.'),
  ('m4-q05', 'Scammers rush you so you don''t stop to check.'),
  ('m4-q06', 'Your PIN unlocks your money; no real bank or shop will ask for it.'),
  ('m4-q07', 'Credit card interest rates are much higher than savings rates.'),
  ('m4-q08', 'A long, unique password stops one leak unlocking all your accounts.'),
  ('m4-q09', 'Very cheap deals are a common way scammers get payment details.'),
  ('m4-q10', 'Acting fast with your bank and a parent can stop more money going.'),
  ('m5-q01', 'Investing is buying things like shares or funds that may grow or pay income.'),
  ('m5-q02', 'Investments can grow more than savings over time, but their value can also fall.'),
  ('m5-q03', 'Five years or more gives time to ride out ups and downs.'),
  ('m5-q04', 'A share is a small piece of ownership in a company.'),
  ('m5-q05', 'Companies share some of their profit with owners as dividends.'),
  ('m5-q06', 'More years means more time for growth to build on growth.'),
  ('m5-q07', 'Betting on tomorrow''s price move is a short-term gamble, not long-term investing.'),
  ('m5-q08', 'Staying invested for years usually matters more than picking the perfect day.'),
  ('m5-q09', 'Any investment can go down as well as up.'),
  ('m5-q10', 'In this app, money is invested for a milestone once your parent approves it.'),
  ('m6-q01', 'The ASX is where Australian shares and ETFs are bought and sold.'),
  ('m6-q02', 'An ETF holds many investments in one fund that trades like a share.'),
  ('m6-q03', 'An index tracks a set list, like the 200 biggest Australian companies.'),
  ('m6-q04', 'A fund that follows an index is called an index fund.'),
  ('m6-q05', 'One broad ETF spreads your money across many companies at once.'),
  ('m6-q06', 'ETF fees are a yearly percentage of the money you have invested.'),
  ('m6-q07', 'A unit is one piece of the fund; owning units means owning part of it.'),
  ('m6-q08', 'Two units cost $96, so $4 is left over.'),
  ('m6-q09', 'A PDS explains what the fund is, what it costs and its risks.'),
  ('m6-q10', 'ETFs trade on the exchange, so their prices move during the day.'),
  ('m7-q01', 'Risk is how much a value can swing up and down.'),
  ('m7-q02', 'Investments that can earn more usually swing more too.'),
  ('m7-q03', 'Cash in a bank doesn''t move up and down in value.'),
  ('m7-q04', 'A bond is a loan to a government or company that pays interest.'),
  ('m7-q05', 'Bonds and cash usually move less, which suits money needed soon.'),
  ('m7-q06', 'One good year doesn''t predict the next one.'),
  ('m7-q07', 'Volatility describes how much prices jump around.'),
  ('m7-q08', 'Halving $100 leaves $50; it must double (rise 100%) to get back to $100.'),
  ('m7-q09', 'Risk comfort is about how you''d feel and act when values drop.'),
  ('m7-q10', 'Higher returns always come with risk; nothing high is guaranteed.'),
  ('m8-q01', 'Diversifying spreads money so no single investment matters too much.'),
  ('m8-q02', 'A world shares fund holds companies across many countries and industries.'),
  ('m8-q03', 'Spreading out cushions one bad result, but markets can still fall together.'),
  ('m8-q04', 'Australian plus global shares means money in more than one country.'),
  ('m8-q05', 'Shares and bonds often move differently, which smooths the ride.'),
  ('m8-q06', 'Rebalancing moves you back to your chosen mix after prices shift it.'),
  ('m8-q07', 'Funds in the same sector often hold the same companies.'),
  ('m8-q08', 'A balanced fund is a ready-made mix of shares, bonds and cash.'),
  ('m8-q09', 'Concentration risk is too much riding on one thing.'),
  ('m8-q10', 'Many ETFs let your family choose its own mix.'),
  ('m9-q01', 'Prices move with results, news, interest rates and how investors feel.'),
  ('m9-q02', 'A dip is a fall in prices, often short.'),
  ('m9-q03', 'Markets have fallen and recovered many times; recoveries can take years.'),
  ('m9-q04', 'Nobody can reliably predict short-term prices.'),
  ('m9-q05', 'Investing the same amount regularly means you don''t need to time the market.'),
  ('m9-q06', 'When the price is lower, the same dollars buy more units.'),
  ('m9-q07', 'A bull market is a stretch of rising prices.'),
  ('m9-q08', 'A bear market is a long stretch of falling prices.'),
  ('m9-q09', 'When rates rise, older bonds paying less become worth less.'),
  ('m9-q10', 'Until you sell, a fall is only on paper and can recover.'),
  ('m10-q01', 'FOMO means fear of missing out.'),
  ('m10-q02', 'Hype often comes from people paid to promote it; check the risks first.'),
  ('m10-q03', 'Selling after a fall turns a paper loss into a real one.'),
  ('m10-q04', 'A plan made calmly helps you avoid rash moves when markets swing.'),
  ('m10-q05', 'Past results don''t promise future ones.'),
  ('m10-q06', 'Watching every move makes small swings feel big.'),
  ('m10-q07', 'Moneysmart is run by the government and isn''t selling anything.'),
  ('m10-q08', 'If it sounds too good to be true, it usually is.'),
  ('m10-q09', 'Herd behaviour is following the crowd without thinking it through.'),
  ('m10-q10', 'A day''s pause helps you decide calmly, not on impulse.'),
  ('m11-q01', '0.20% of $1,000 is $2 a year.'),
  ('m11-q02', 'Brokerage is the fee for each buy or sell.'),
  ('m11-q03', 'Every trade can cost a fee, so lots of trading adds up.'),
  ('m11-q04', 'A 0.8% yearly difference compounds into a big gap over 30 years.'),
  ('m11-q05', 'Fees are charged in good years and bad years.'),
  ('m11-q06', 'Fewer, bigger buys mean fewer trading fees.'),
  ('m11-q07', 'The PDS lists a fund''s fees and costs.'),
  ('m11-q08', 'Cheap is good only if the fund also holds what you want.'),
  ('m11-q09', 'The spread is the small gap between buying and selling prices.'),
  ('m11-q10', 'The management fee is a yearly percentage of your balance.'),
  ('m12-q01', 'Super is money saved for when you retire.'),
  ('m12-q02', 'Super stays invested for decades, until retirement.'),
  ('m12-q03', 'From 1 July 2025 employers pay 12% of ordinary wages into super.'),
  ('m12-q04', 'Under-18s get super when they work more than 30 hours in a week.'),
  ('m12-q05', 'Regular payments plus decades of compounding add up.'),
  ('m12-q06', 'Super is locked until you reach retirement age and meet the conditions.'),
  ('m12-q07', 'Each account can charge its own fees.'),
  ('m12-q08', 'Long-term means many years or decades.'),
  ('m12-q09', 'Starting early and sticking with it gives compounding the most time.'),
  ('m12-q10', 'Moneysmart is free, independent and run by the government.')
  ) as v(id, why)
 where a.question_id = v.id;

create table private.quiz_runs (
  teen_id    uuid not null references public.teens (id) on delete cascade,
  module_id  text not null references public.modules (id),
  checked    jsonb not null default '{}'::jsonb,   -- {"<question id>": <option index>}
  started_at timestamptz not null default now(),
  primary key (teen_id, module_id)
);
alter table private.quiz_runs enable row level security;
revoke all on private.quiz_runs from public, anon, authenticated;

-- start_quiz: also starts a fresh run (no checked answers yet).
create or replace function public.start_quiz(p_module text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_teen uuid := private.require_teen();
  m record;
begin
  select * into m from private.check_module_open(v_teen, p_module);
  insert into private.quiz_runs (teen_id, module_id) values (v_teen, p_module)
  on conflict (teen_id, module_id) do update set checked = '{}'::jsonb, started_at = now();
  return jsonb_build_object(
    'module_id', p_module,
    'questions', (
      select jsonb_agg(jsonb_build_object(
               'id', q.id,
               'prompt', q.prompt,
               'options', (select jsonb_agg(jsonb_build_object('i', o.ord - 1, 'text', o.txt) order by random())
                             from unnest(q.options) with ordinality as o(txt, ord)))
             order by random())
        from public.questions q
       where q.module_id = p_module));
end $$;

-- Right or not quite, plus the one-line why. The first answer checked for a question is the one
-- that counts: asking again returns the same result for the same first answer.
create or replace function public.check_answer(p_module text, p_question text, p_option integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_teen uuid := private.require_teen();
  m record;
  r private.quiz_runs;
  v_pick integer;
  v_right integer;
  v_why text;
  v_n integer;
begin
  select * into m from private.check_module_open(v_teen, p_module);
  select a.correct_index, a.why, coalesce(array_length(q.options, 1), 0) into v_right, v_why, v_n
    from public.questions q join public.question_answers a on a.question_id = q.id
   where q.id = p_question and q.module_id = p_module;
  if v_right is null then raise exception 'That question is not in this module.'; end if;
  if p_option is null or p_option < 0 or p_option >= v_n then raise exception 'Pick one of the answers.'; end if;
  -- A quiz saved on the phone before runs existed gets its run here.
  insert into private.quiz_runs (teen_id, module_id) values (v_teen, p_module) on conflict do nothing;
  select * into r from private.quiz_runs where teen_id = v_teen and module_id = p_module for update;
  if r.checked ? p_question then
    v_pick := (r.checked ->> p_question)::int;
  else
    v_pick := p_option;
    update private.quiz_runs set checked = checked || jsonb_build_object(p_question, p_option)
     where teen_id = v_teen and module_id = p_module;
  end if;
  return jsonb_build_object('question', p_question, 'answer', v_pick, 'right', v_pick = v_right, 'why', v_why);
end $$;

revoke all on function public.check_answer(text, text, integer) from public, anon;
grant execute on function public.check_answer(text, text, integer) to authenticated;

-- submit_quiz: checked answers win over anything sent, then the run ends.
do $do$
declare
  src text := pg_get_functiondef('public.submit_quiz(text, jsonb)'::regprocedure);
  anchor text := '  select * into m from private.check_module_open(v_teen, p_module);';
begin
  if position(anchor in src) = 0 then raise exception 'submit_quiz anchor not found'; end if;
  src := replace(src, anchor, anchor || '
  if jsonb_typeof(p_answers) = ''object'' then
    p_answers := p_answers || coalesce((select r.checked from private.quiz_runs r where r.teen_id = v_teen and r.module_id = p_module), ''{}''::jsonb);
  end if;
  delete from private.quiz_runs where teen_id = v_teen and module_id = p_module;');
  execute src;
end $do$;
