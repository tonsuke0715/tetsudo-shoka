begin;
create or replace function public.list_my_classrooms()
returns table(room_id uuid,title text,join_code uuid,active boolean,expires_at timestamptz,created_at timestamptz)
language sql security definer set search_path='' as $$
 select r.id,r.title,r.join_code,r.active,r.expires_at,r.created_at
 from public.rooms r join public.teachers t on t.user_id=r.owner_id
 where r.owner_id=auth.uid() order by r.created_at desc;
$$;
create or replace function public.delete_my_classroom(p_room uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.rooms r where r.id=p_room and r.owner_id=auth.uid()
 and exists(select 1 from public.teachers t where t.user_id=auth.uid());
 if not found then raise exception 'Access denied'; end if;
end; $$;
revoke all on function public.list_my_classrooms(),public.delete_my_classroom(uuid) from public,anon,authenticated;
grant execute on function public.list_my_classrooms(),public.delete_my_classroom(uuid) to authenticated;
commit;
select proname from pg_proc join pg_namespace n on n.oid=pronamespace where n.nspname='public' and proname in ('list_my_classrooms','delete_my_classroom') order by proname;
