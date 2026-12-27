-- Stage 16: plain words. What the weather says about a fall, three risks on every fund, and the fund
-- facts for someone who isn't logged in. Words and reference data only; nothing about a family changes.

create or replace function private.wx_scene_line(p_scene text)
returns text language sql immutable set search_path = '' as $$
  select case p_scene
    when 'rain' then 'A rainy month: prices fell, so the investments may be worth less than before. Plants show time and money put in, so they don’t shrink.'
    when 'cloud' then 'A cloudy month: prices slipped a little. Clouds pass, but nobody knows when.'
    when 'rainbow' then 'A rainbow: after last month''s dip, prices picked up again.'
    else private.wx_line(p_scene) end
$$;
create or replace function private.wx_line(w text)
returns text language sql immutable set search_path = '' as $$
  select case w
    when 'sun' then 'A sunny month: prices rose a little.'
    when 'part' then 'A calm month: prices barely moved.'
    else 'A cloudy month: prices fell. Clouds pass, but nobody knows when.' end
$$;

-- Three plain risks for each kind of fund, worded the same way on every fund page.
alter table public.etf_categories add column if not exists risks text[] not null default '{}';
update public.etf_categories c set risks = x.r || array['It could be worth less than you put in when the money is needed.']
  from (values
    ('au', array['The whole share market can fall at once, and this fund falls with it.', 'It’s all in one country, and a few big banks and miners make up a large part.']),
    ('sm', array['The whole share market can fall at once, and this fund falls with it.', 'Smaller companies fail more often than large ones, and their prices swing more.']),
    ('gl', array['World share markets can fall at once, and this fund falls with them.', 'If the Australian dollar rises, overseas shares are worth less here, unless the fund removes currency moves.']),
    ('em', array['Share markets can fall at once, and this fund falls with them.', 'Politics, currencies and trading rules can change quickly in these countries.']),
    ('se', array['The whole share market can fall at once, and this fund falls with it.', 'Every company is in one industry, so one piece of bad news can hit them all.']),
    ('pr', array['Property prices can fall, and higher interest rates often push them down.', 'Shops, offices and warehouses can sit empty and earn less rent.']),
    ('bo', array['When interest rates rise, the value of bonds falls.', 'A borrower might not pay back what it owes.']),
    ('ca', array['Prices in the shops can rise faster than the interest, so the money buys less.', 'It isn’t a bank account, so the government’s deposit guarantee doesn’t cover it.']),
    ('di', array['It holds shares, so it falls when share markets fall.', 'Shares and bonds can fall at the same time, as they did in 2022.']),
    ('et', array['The whole share market can fall at once, and this fund falls with it.', 'Leaving some industries out means it can do worse than the wider market for years.'])
  ) x(code, r) where c.code = x.code;
update public.etf_categories set purpose = 'A focus on one industry, such as technology or healthcare.' where code = 'se' and purpose like '%bet on one industry%';

do $$
declare v text := pg_get_functiondef('public.reference_data()'::regprocedure); w text;
begin
  w := replace(v, '''moves'', c.moves,', '''moves'', c.moves, ''risks'', c.risks,');
  if w = v then raise exception 'reference_data has changed: update this migration'; end if;
  execute w;
end $$;

-- What a fund is, for the fund's own page. The page opens without logging in, so this does too.
create or replace function public.fund_facts(p_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', e.code, 'name', e.name, 'description', e.description, 'fee', e.fee, 'risk', e.risk,
           'purpose', c.purpose, 'moves', c.moves, 'risks', c.risks)
    from public.etfs e join public.etf_categories c on c.code = e.category
   where e.code = upper(left(p_code, 12))
$$;
revoke all on function public.fund_facts(text) from public;
grant execute on function public.fund_facts(text) to anon, authenticated;

-- Quiet hours are on for a teen, 9 pm to 7 am, until they choose otherwise. `quiet_off` is their choice
-- to have none; a row from before this column simply starts with them on.
alter table public.notification_prefs add column if not exists quiet_off boolean not null default false;
create or replace function private.quiet_until(p_user uuid)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare pr public.notification_prefs; l timestamp := private.syd_now(); h integer; quiet boolean; until timestamp;
begin
  select * into pr from public.notification_prefs where user_id = p_user;
  if pr.quiet_from is null and not coalesce(pr.quiet_off, false) and exists (select 1 from public.teens where id = p_user) then
    pr.quiet_from := 21; pr.quiet_to := 7;
  end if;
  if pr.quiet_from is null or pr.quiet_from = pr.quiet_to then return null; end if;
  h := extract(hour from l);
  quiet := case when pr.quiet_from < pr.quiet_to then h >= pr.quiet_from and h < pr.quiet_to
                else h >= pr.quiet_from or h < pr.quiet_to end;
  if not quiet then return null; end if;
  until := l::date + make_interval(hours => pr.quiet_to);
  if until <= l then until := until + interval '1 day'; end if;
  return until at time zone 'Australia/Sydney';
end $$;
