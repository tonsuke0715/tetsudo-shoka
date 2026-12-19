begin;
-- Apply only after 005–007. No source content is seeded before review.
create table public.source_segments (
 source_id text not null check(source_id ~ '^S[0-9]{3}$'),
 source_version integer not null check(source_version>0),
 segment_id text not null check(char_length(segment_id) between 6 and 100 and left(segment_id,5)=source_id||'-'),
 title text not null check(char_length(title) between 1 and 500),
 position text not null check(char_length(position) between 1 and 200),
 kind text not null check(kind in ('原文','翻刻','要約')),
 body text not null check(char_length(body) between 1 and 10000),
 primary key(source_id,source_version,segment_id)
);
create table public.room_source_segments (
 room_id uuid not null references public.rooms(id) on delete cascade,
 source_id text not null,
 source_version integer not null,
 segment_id text not null,
 primary key(room_id,source_id,source_version,segment_id),
 foreign key(source_id,source_version,segment_id) references public.source_segments(source_id,source_version,segment_id)
);
create table public.question_source_refs (
 room_id uuid not null,
 note_id uuid not null,
 source_id text not null,
 source_version integer not null,
 segment_id text not null,
 role text not null check(role in ('きっかけ','根拠')),
 primary key(room_id,note_id,source_id,source_version,segment_id,role),
 foreign key(room_id,note_id) references public.questions(room_id,id) on delete cascade,
 foreign key(room_id,source_id,source_version,segment_id) references public.room_source_segments(room_id,source_id,source_version,segment_id) on delete cascade
);
alter table public.source_segments enable row level security;
alter table public.room_source_segments enable row level security;
alter table public.question_source_refs enable row level security;
revoke all on public.source_segments,public.room_source_segments,public.question_source_refs from public,anon,authenticated;
create function public.submit_question_with_refs(p_room uuid,p_body text,p_kind text,p_source text,p_refs jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare q uuid; item jsonb; sid text; ver integer; seg text; rel text;
begin
 if p_refs is null or jsonb_typeof(p_refs)<>'array' then raise exception 'Invalid references'; end if;
 if jsonb_array_length(p_refs)>20 then raise exception 'Too many references'; end if;
 q:=public.submit_question(p_room,p_body,p_kind,p_source);
 for item in select value from jsonb_array_elements(p_refs) loop
  if jsonb_typeof(item)<>'object' then raise exception 'Invalid reference'; end if;
  sid:=item->>'sourceId'; ver:=(item->>'sourceVersion')::integer; seg:=item->>'segmentId'; rel:=item->>'role';
  if sid is null or ver is null or seg is null or rel is null or rel not in ('きっかけ','根拠') then raise exception 'Invalid reference'; end if;
  if not exists(select 1 from public.room_source_segments s where s.room_id=p_room and s.source_id=sid and s.source_version=ver and s.segment_id=seg) then raise exception 'Source not presented'; end if;
  insert into public.question_source_refs values(p_room,q,sid,ver,seg,rel) on conflict do nothing;
 end loop;
 return q;
end; $$;
create function public.read_question_source_refs(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner_access boolean:=public.question_board_owner(p_room);
begin
 if not owner_access and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('noteId',r.note_id,'sourceId',r.source_id,'sourceVersion',r.source_version,'segmentId',r.segment_id,'role',r.role,'title',s.title,'position',s.position,'kind',s.kind,'text',s.body) order by r.note_id,r.source_id,r.source_version,r.segment_id,r.role)
 from public.question_source_refs r join public.questions q on q.room_id=r.room_id and q.id=r.note_id
 join public.source_segments s on s.source_id=r.source_id and s.source_version=r.source_version and s.segment_id=r.segment_id
 where r.room_id=p_room and (owner_access or q.published or q.user_id=auth.uid())),'[]'::jsonb);
end; $$;
revoke all on function public.submit_question_with_refs(uuid,text,text,text,jsonb),public.read_question_source_refs(uuid) from public,anon,authenticated;
grant execute on function public.submit_question_with_refs(uuid,text,text,text,jsonb),public.read_question_source_refs(uuid) to authenticated;
commit;
