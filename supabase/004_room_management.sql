begin;
alter table public.rooms add column if not exists class_name text not null default '未分類' check(char_length(class_name) between 1 and 80);
alter table public.rooms add column if not exists subject_name text not null default '未分類' check(char_length(subject_name) between 1 and 80);
drop function if exists public.list_my_classrooms();
create or replace function public.list_my_classrooms()
returns table(room_id uuid,title text,join_code uuid,active boolean,expires_at timestamptz,created_at timestamptz,class_name text,subject_name text,member_count bigint,vote_count bigint)
language sql security definer set search_path='' as $$
 select r.id,r.title,r.join_code,r.active,r.expires_at,r.created_at,r.class_name,r.subject_name,(select count(*) from public.members m where m.room_id=r.id),(select count(*) from public.votes v join public.polls p on p.id=v.poll_id where p.room_id=r.id and p.id=(select q.id from public.polls q where q.room_id=r.id order by q.id limit 1))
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
create or replace function public.update_classroom_metadata(p_room uuid,p_title text,p_class text,p_subject text)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.rooms r set title=trim(p_title),class_name=trim(p_class),subject_name=trim(p_subject)
 where r.id=p_room and r.owner_id=auth.uid() and exists(select 1 from public.teachers t where t.user_id=auth.uid());
 if not found then raise exception 'Access denied'; end if;
end; $$;
create or replace function public.create_classroom_classified(p_title text,p_class text,p_subject text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.rooms;
begin
 if not exists(select 1 from public.teachers where user_id=auth.uid()) then raise exception 'Teacher access required'; end if;
 insert into public.rooms(owner_id,title,class_name,subject_name) values(auth.uid(),trim(p_title),trim(p_class),trim(p_subject)) returning * into r;
 return jsonb_build_object('room_id',r.id,'join_code',r.join_code);
end; $$;
revoke all on function public.update_classroom_metadata(uuid,text,text,text),public.create_classroom_classified(text,text,text) from public,anon,authenticated;
grant execute on function public.update_classroom_metadata(uuid,text,text,text),public.create_classroom_classified(text,text,text) to authenticated;
create or replace function public.reopen_my_classroom(p_room uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.rooms set active=true,expires_at=now()+interval '8 hours' where id=p_room and owner_id=auth.uid() and exists(select 1 from public.teachers where user_id=auth.uid());
 if not found then raise exception 'Access denied'; end if;
end; $$;
revoke all on function public.reopen_my_classroom(uuid) from public,anon,authenticated;
grant execute on function public.reopen_my_classroom(uuid) to authenticated;
create or replace function public.end_my_classroom(p_room uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.rooms set active=false where id=p_room and owner_id=auth.uid() and exists(select 1 from public.teachers where user_id=auth.uid());
 if not found then raise exception 'Access denied'; end if;
 update public.polls set accepting=false where room_id=p_room;
end; $$;
revoke all on function public.end_my_classroom(uuid) from public,anon,authenticated;
grant execute on function public.end_my_classroom(uuid) to authenticated;
commit;
select proname from pg_proc join pg_namespace n on n.oid=pronamespace where n.nspname='public' and proname in ('list_my_classrooms','delete_my_classroom','update_classroom_metadata','create_classroom_classified','reopen_my_classroom','end_my_classroom') order by proname;
