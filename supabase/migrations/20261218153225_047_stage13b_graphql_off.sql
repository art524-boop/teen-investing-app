-- Stage 13b: the app never uses GraphQL, and the GraphQL function's grants belong to the platform
-- (they can't be revoked from here), so /graphql/v1 (served as /rpc/graphql) is refused at the
-- request hook for every caller. This closes a way around the parent PIN gate, which checks REST
-- paths only. The rest of the hook is unchanged from 043.
create or replace function hooks.pre_request()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_path text; v_guarded boolean;
begin
  begin
    v_path := current_setting('request.path', true);
    if v_path = '/rpc/graphql' then
      raise exception using errcode = '42501', message = 'GraphQL is switched off for this app.', hint = 'graphql_off';
    end if;
    v_guarded := v_path is not null and (private.pin_guarded(v_path) or private.pin_guarded_write(v_path, current_setting('request.method', true)));
  exception
    when insufficient_privilege then raise;
    when others then
      raise warning 'pre_request: path check failed (sqlstate %); request allowed', sqlstate;
      return;
  end;
  if not v_guarded then return; end if;
  perform private.pin_gate();
end $$;
