begin;
create or replace function public.create_poll(p_room uuid,p_prompt text,p_options text[])
returns uuid language plpgsql security definer set search_path='' as $$
declare pid uuid;
begin
 if not exists(select 1 from public.rooms r join public.teachers t on t.user_id=r.owner_id where r.id=p_room and r.owner_id=auth.uid() and r.active and r.expires_at>now()) then raise exception 'Teacher access required'; end if;
 if p_options is null or cardinality(p_options) not between 2 and 8 or array_ndims(p_options)<>1 or array_lower(p_options,1)<>1 or exists(select 1 from unnest(p_options) x where x is null or char_length(trim(x)) not between 1 and 100) then raise exception 'Invalid options'; end if;
 insert into public.polls(room_id,prompt,options) values(p_room,p_prompt,p_options) returning id into pid;
 return pid;
end; $$;
create or replace function public.submit_vote(p_poll uuid,p_choice integer)
returns void language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 select cardinality(p.options) into n from public.polls p join public.rooms r on r.id=p.room_id where p.id=p_poll and p.accepting and r.active and r.expires_at>now() and (r.owner_id=auth.uid() or exists(select 1 from public.members m where m.room_id=r.id and m.user_id=auth.uid())) for share of p,r;
 if n is null or p_choice is null or p_choice not between 1 and n then raise exception 'Vote not allowed'; end if;
 insert into public.votes(poll_id,user_id,choice) values(p_poll,auth.uid(),p_choice) on conflict(poll_id,user_id) do nothing;
end; $$;
create or replace function public.poll_results(p_poll uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.polls; teacher boolean;
begin
 select q.* into p from public.polls q join public.rooms r on r.id=q.room_id where q.id=p_poll and r.active and r.expires_at>now() and (r.owner_id=auth.uid() or exists(select 1 from public.members m where m.room_id=r.id and m.user_id=auth.uid()));
 if not found then raise exception 'Access denied'; end if;
 select exists(select 1 from public.rooms r join public.teachers t on t.user_id=r.owner_id where r.id=p.room_id and r.owner_id=auth.uid()) into teacher;
 return jsonb_build_object('prompt',p.prompt,'options',p.options,'accepting',p.accepting,'published',p.published,'my_choice',(select choice from public.votes where poll_id=p.id and user_id=auth.uid()),'counts',case when teacher or p.published then (select jsonb_agg((select count(*) from public.votes v where v.poll_id=p.id and v.choice=i) order by i) from generate_series(1,cardinality(p.options)) i) else null end);
end; $$;
create or replace function public.set_poll_state(p_poll uuid,p_accepting boolean,p_published boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.polls p set accepting=p_accepting,published=p_published from public.rooms r where p.id=p_poll and r.id=p.room_id and r.owner_id=auth.uid() and r.active and r.expires_at>now() and exists(select 1 from public.teachers t where t.user_id=auth.uid());
 if not found then raise exception 'Teacher access required'; end if;
end; $$;
create or replace function public.list_room_polls(p_room uuid)
returns table(id uuid,prompt text) language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.rooms r where r.id=p_room and r.active and r.expires_at>now() and (r.owner_id=auth.uid() or exists(select 1 from public.members m where m.room_id=r.id and m.user_id=auth.uid()))) then raise exception 'Access denied'; end if;
 return query select p.id,p.prompt from public.polls p where p.room_id=p_room;
end; $$;
revoke all on function public.create_poll(uuid,text,text[]),public.submit_vote(uuid,integer),public.poll_results(uuid),public.set_poll_state(uuid,boolean,boolean),public.list_room_polls(uuid) from public,anon,authenticated;
grant execute on function public.create_poll(uuid,text,text[]),public.submit_vote(uuid,integer),public.poll_results(uuid),public.set_poll_state(uuid,boolean,boolean),public.list_room_polls(uuid) to authenticated;
commit;
select proname from pg_proc join pg_namespace n on n.oid=pronamespace where n.nspname='public' and proname in ('create_poll','submit_vote','poll_results','set_poll_state','list_room_polls') order by proname;