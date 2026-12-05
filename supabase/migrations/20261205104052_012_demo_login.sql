-- Demo family: one parent + one teen in their own family, opened with a demo code and no other
-- login step. Only the demo-login Edge Function (service role) can read this table.
--
--   * The code is stored only as a SHA-256 hash, set from the SQL editor — never in the repo
--     (the repo is public).
--   * The demo parent's password and authenticator secret, and the demo teen's PIN, live here so
--     the function can sign them in. They only open the demo family, which RLS keeps apart from
--     every real family. Wrong codes count toward the same 15-minute block as invite codes.
create table private.demo_family (
  id            integer primary key default 1 check (id = 1),
  code_hash     text not null,
  parent_id     uuid,
  teen_id       uuid,
  parent_email  text,
  parent_password text,
  factor_id     uuid,
  totp_secret   text,
  teen_pin      text,
  updated_at    timestamptz not null default now()
);
alter table private.demo_family enable row level security;
revoke all on private.demo_family from public, anon, authenticated;

-- The demo's sign-in details, only for the right code hash (service role only).
create or replace function public.svc_demo_get(p_code_hash text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(d) - 'code_hash' from private.demo_family d where d.code_hash = p_code_hash
$$;

create or replace function public.svc_demo_save(p jsonb)
returns void language sql security definer set search_path = '' as $$
  update private.demo_family set
    parent_id = coalesce((p ->> 'parent_id')::uuid, parent_id),
    teen_id = coalesce((p ->> 'teen_id')::uuid, teen_id),
    parent_email = coalesce(p ->> 'parent_email', parent_email),
    parent_password = coalesce(p ->> 'parent_password', parent_password),
    factor_id = coalesce((p ->> 'factor_id')::uuid, factor_id),
    totp_secret = coalesce(p ->> 'totp_secret', totp_secret),
    teen_pin = coalesce(p ->> 'teen_pin', teen_pin),
    updated_at = now()
  where id = 1
$$;

revoke all on function public.svc_demo_get(text), public.svc_demo_save(jsonb) from public, anon, authenticated;
grant execute on function public.svc_demo_get(text), public.svc_demo_save(jsonb) to service_role;
