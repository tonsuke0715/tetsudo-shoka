begin;
alter table public.inquiry_sessions add column reflection_at timestamptz, add column reflection_closed_at timestamptz;
create table public.reflections (
 room_id uuid not null references public.inquiry_sessions(room_id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 decision text not null check(decision in ('維持','修正','保留','初期記録なし')),
 current_thought text not null check(char_length(trim(current_thought)) between 1 and 1000),
 reason text not null check(char_length(trim(reason)) between 1 and 1000),
 influence text not null check(char_length(influence)<=1000),
 uncertainty text not null check(char_length(uncertainty)<=1000),
 saved_at timestamptz not null default now(),
 primary key(room_id,user_id)
);
create table public.reflection_refs (
 room_id uuid not null,user_id uuid not null,source_id text not null,source_version integer not null,segment_id text not null,
 primary key(room_id,user_id,source_id,source_version,segment_id),
 foreign key(room_id,user_id) references public.reflections(room_id,user_id) on delete cascade,
 foreign key(room_id,source_id,source_version,segment_id) references public.room_source_segments(room_id,source_id,source_version,segment_id)
);
alter table public.reflections enable row level security;
alter table public.reflection_refs enable row level security;
revoke all on public.reflections,public.reflection_refs from public,anon,authenticated;
create function public.set_reflection_phase(p_room uuid,p_close boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room and active and expires_at>now() for update;
 if not found then raise exception 'Room closed'; end if;
 if p_close then
 update public.inquiry_sessions set reflection_closed_at=clock_timestamp() where room_id=p_room and reflection_at is not null and reflection_closed_at is null;
 else
 update public.inquiry_sessions set reflection_at=clock_timestamp() where room_id=p_room and discussion_at is not null and reflection_at is null;
 end if;
 if not found then raise exception 'Invalid phase'; end if;
end; $$;
create function public.save_reflection(p_room uuid,p_decision text,p_thought text,p_reason text,p_influence text,p_uncertainty text,p_refs jsonb) returns void language plpgsql security definer set search_path='' as $$
declare item jsonb; has_initial boolean;
begin
 perform 1 from public.rooms where id=p_room for update;
 if not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 if not exists(select 1 from public.inquiry_sessions where room_id=p_room and reflection_at is not null and reflection_closed_at is null) then raise exception 'Reflection closed'; end if;
 select exists(select 1 from public.initial_thoughts where room_id=p_room and user_id=auth.uid()) into has_initial;
 if has_initial and p_decision='初期記録なし' or not has_initial and p_decision is distinct from '初期記録なし' then raise exception 'Invalid decision'; end if;
 if jsonb_typeof(p_refs) is distinct from 'array' then raise exception 'Invalid references'; end if;
 if jsonb_array_length(p_refs)>20 then raise exception 'Too many references'; end if;
 insert into public.reflections(room_id,user_id,decision,current_thought,reason,influence,uncertainty,saved_at) values(p_room,auth.uid(),p_decision,trim(p_thought),trim(p_reason),coalesce(trim(p_influence),''),coalesce(trim(p_uncertainty),''),clock_timestamp())
 on conflict(room_id,user_id) do update set decision=excluded.decision,current_thought=excluded.current_thought,reason=excluded.reason,influence=excluded.influence,uncertainty=excluded.uncertainty,saved_at=excluded.saved_at;
 delete from public.reflection_refs where room_id=p_room and user_id=auth.uid();
 for item in select value from jsonb_array_elements(p_refs) loop
 insert into public.reflection_refs values(p_room,auth.uid(),item->>'sourceId',(item->>'sourceVersion')::integer,item->>'segmentId') on conflict do nothing;
 end loop;
end; $$;
create function public.read_reflections(p_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare own boolean:=public.question_board_owner(p_room);
begin
 if not own and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return (select jsonb_build_object('discussionAt',s.discussion_at,'reflectionAt',s.reflection_at,'closedAt',s.reflection_closed_at,'records',coalesce((select jsonb_agg(jsonb_build_object('initial',case when i.user_id is null then null else jsonb_build_object('hypothesis',i.hypothesis,'reason',i.reason,'uncertainty',i.uncertainty,'savedAt',i.saved_at) end,'decision',r.decision,'thought',r.current_thought,'reason',r.reason,'influence',r.influence,'uncertainty',r.uncertainty,'savedAt',r.saved_at,'refs',coalesce((select jsonb_agg(jsonb_build_object('sourceId',x.source_id,'sourceVersion',x.source_version,'segmentId',x.segment_id)) from public.reflection_refs x where x.room_id=r.room_id and x.user_id=r.user_id),'[]'::jsonb)) order by r.saved_at) from public.reflections r left join public.initial_thoughts i on i.room_id=r.room_id and i.user_id=r.user_id where r.room_id=p_room and (own or r.user_id=auth.uid())),'[]'::jsonb)) from public.inquiry_sessions s where s.room_id=p_room);
end; $$;
revoke all on function public.set_reflection_phase(uuid,boolean),public.save_reflection(uuid,text,text,text,text,text,jsonb),public.read_reflections(uuid) from public,anon,authenticated;
grant execute on function public.set_reflection_phase(uuid,boolean),public.save_reflection(uuid,text,text,text,text,text,jsonb),public.read_reflections(uuid) to authenticated;
commit;
