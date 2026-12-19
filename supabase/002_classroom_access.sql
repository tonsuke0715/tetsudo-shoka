begin;
create table public.teachers (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.teachers enable row level security;
revoke all on public.teachers from public, anon, authenticated;
create function public.create_classroom(p_title text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
 if auth.uid() is null or not exists(select 1 from public.teachers where user_id=auth.uid()) then raise exception 'Teacher access required'; end if;
 insert into public.rooms(owner_id,title) values(auth.uid(),p_title) returning * into r;
 return jsonb_build_object('room_id',r.id,'join_code',r.join_code);
end; $$;
create function public.join_classroom(p_code uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select id into rid from public.rooms where join_code=p_code and active and expires_at>now() for share;
 if rid is null then raise exception 'Invalid or expired room'; end if;
 insert into public.members(room_id,user_id) values(rid,auth.uid()) on conflict do nothing;
 return rid;
end; $$;
revoke all on function public.create_classroom(text),public.join_classroom(uuid) from public,anon,authenticated;
grant execute on function public.create_classroom(text),public.join_classroom(uuid) to authenticated;
commit;
select proname from pg_proc join pg_namespace n on n.oid=pronamespace where n.nspname='public' and proname in ('create_classroom','join_classroom') order by proname;