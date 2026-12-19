begin;
create table public.inquiry_sessions (
 room_id uuid primary key references public.rooms(id) on delete cascade,
 prompt text not null check(char_length(trim(prompt)) between 1 and 500),
 discussion_at timestamptz
);
create table public.initial_thoughts (
 room_id uuid not null references public.inquiry_sessions(room_id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 hypothesis text not null check(char_length(trim(hypothesis)) between 1 and 1000),
 reason text not null check(char_length(trim(reason)) between 1 and 1000),
 uncertainty text not null check(char_length(uncertainty)<=1000),
 saved_at timestamptz not null default now(),
 primary key(room_id,user_id)
);
create table public.initial_thought_refs (
 room_id uuid not null,user_id uuid not null,source_id text not null,source_version integer not null,segment_id text not null,
 primary key(room_id,user_id,source_id,source_version,segment_id),
 foreign key(room_id,user_id) references public.initial_thoughts(room_id,user_id) on delete cascade,
 foreign key(room_id,source_id,source_version,segment_id) references public.room_source_segments(room_id,source_id,source_version,segment_id)
);
alter table public.inquiry_sessions enable row level security;
alter table public.initial_thoughts enable row level security;
alter table public.initial_thought_refs enable row level security;
revoke all on public.inquiry_sessions,public.initial_thoughts,public.initial_thought_refs from public,anon,authenticated;
create function public.start_initial_thinking(p_room uuid,p_prompt text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room and active and expires_at>now() for update;
 if not found then raise exception 'Room closed'; end if;
 insert into public.inquiry_sessions(room_id,prompt) values(p_room,trim(p_prompt));
end; $$;
create function public.save_initial_thought(p_room uuid,p_hypothesis text,p_reason text,p_uncertainty text,p_refs jsonb) returns void language plpgsql security definer set search_path='' as $$
declare item jsonb;
begin
 perform 1 from public.rooms where id=p_room for update;
 if not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 if not exists(select 1 from public.inquiry_sessions where room_id=p_room and discussion_at is null) then raise exception 'Initial thinking closed'; end if;
 if p_refs is null or jsonb_typeof(p_refs)<>'array' then raise exception 'Invalid references'; end if;
 if jsonb_array_length(p_refs)>20 then raise exception 'Too many references'; end if;
 insert into public.initial_thoughts(room_id,user_id,hypothesis,reason,uncertainty) values(p_room,auth.uid(),trim(p_hypothesis),trim(p_reason),coalesce(trim(p_uncertainty),''))
 on conflict(room_id,user_id) do update set hypothesis=excluded.hypothesis,reason=excluded.reason,uncertainty=excluded.uncertainty,saved_at=now();
 delete from public.initial_thought_refs where room_id=p_room and user_id=auth.uid();
 for item in select value from jsonb_array_elements(p_refs) loop
 insert into public.initial_thought_refs values(p_room,auth.uid(),item->>'sourceId',(item->>'sourceVersion')::integer,item->>'segmentId') on conflict do nothing;
 end loop;
end; $$;
create function public.begin_inquiry_discussion(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room and active and expires_at>now() for update;
 if not found then raise exception 'Room closed'; end if;
 update public.inquiry_sessions set discussion_at=now() where room_id=p_room and discussion_at is null;
 if not found then raise exception 'No open initial phase'; end if;
end; $$;
create function public.read_initial_thinking(p_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare own boolean:=public.question_board_owner(p_room);
begin
 if not own and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return (select jsonb_build_object('prompt',s.prompt,'discussionAt',s.discussion_at,'records',coalesce((select jsonb_agg(jsonb_build_object('hypothesis',t.hypothesis,'reason',t.reason,'uncertainty',t.uncertainty,'savedAt',t.saved_at,'refs',coalesce((select jsonb_agg(jsonb_build_object('sourceId',r.source_id,'sourceVersion',r.source_version,'segmentId',r.segment_id)) from public.initial_thought_refs r where r.room_id=t.room_id and r.user_id=t.user_id),'[]'::jsonb)) order by t.saved_at) from public.initial_thoughts t where t.room_id=p_room and (own or t.user_id=auth.uid())),'[]'::jsonb)) from public.inquiry_sessions s where s.room_id=p_room);
end; $$;
revoke all on function public.start_initial_thinking(uuid,text),public.save_initial_thought(uuid,text,text,text,jsonb),public.begin_inquiry_discussion(uuid),public.read_initial_thinking(uuid) from public,anon,authenticated;
grant execute on function public.start_initial_thinking(uuid,text),public.save_initial_thought(uuid,text,text,text,jsonb),public.begin_inquiry_discussion(uuid),public.read_initial_thinking(uuid) to authenticated;
commit;
