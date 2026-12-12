-- Stage 8 C12: "Investing basics" becomes the second topic (opens with the Level 1 milestone),
-- and "Earning and banking" moves to third (Level 2). Garden features follow the topic's position.
-- The demo teen's third passed module moves from m3 (Earning and banking) to m5 (Investing basics).

update public.topics t
   set sort_order = v.sort_order, unlock_level = v.unlock_level
  from (values ('Investing basics', 2, 1), ('Earning and banking', 3, 2)) as v(title, sort_order, unlock_level)
 where t.title = v.title;

do $do$
declare
  src text := pg_get_functiondef('private.reset_demo()'::regprocedure);
  old text := 'perform private.demo_module(v_teen, 17, ''m3'', 8, 1);';
begin
  if position(old in src) = 0 then raise exception 'reset_demo anchor not found'; end if;
  execute replace(src, old, 'perform private.demo_module(v_teen, 17, ''m5'', 8, 1);');
end $do$;
