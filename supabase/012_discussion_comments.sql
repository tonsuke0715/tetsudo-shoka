begin;
create table public.discussion_comments (
 id uuid primary key default gen_random_uuid(),room_id uuid not null,note_id uuid not null,user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('根拠を尋ねる','考えを付け加える','別の考えを示す','資料から確かめる','新たな疑問')),
 body text not null check(char_length(trim(body)) between 1 and 500),published boolean not null default false,created_at timestamptz not null default now(),
 unique(room_id,id),foreign key(room_id,note_id) references public.questions(room_id,id) on delete cascade
);
create table public.discussion_comment_refs (
 room_id uuid not null,comment_id uuid not null,source_id text not null,source_version integer not null,segment_id text not null,
 primary key(room_id,comment_id,source_id,source_version,segment_id),
 foreign key(room_id,comment_id) references public.discussion_comments(room_id,id) on delete cascade,
 foreign key(room_id,source_id,source_version,segment_id) references public.room_source_segments(room_id,source_id,source_version,segment_id)
);
alter table public.discussion_comments enable row level security;
alter table public.discussion_comment_refs enable row level security;
revoke all on public.discussion_comments,public.discussion_comment_refs from public,anon,authenticated;
create function public.submit_discussion_comment(p_room uuid,p_note uuid,p_kind text,p_body text,p_refs jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare cid uuid; item jsonb;
begin
 perform 1 from public.rooms where id=p_room for update;
 if not public.question_board_member(p_room) or not exists(select 1 from public.inquiry_sessions where room_id=p_room and discussion_at is not null) then raise exception 'Discussion not open'; end if;
 if not exists(select 1 from public.questions where room_id=p_room and id=p_note and published) then raise exception 'Note not available'; end if;
 if jsonb_typeof(p_refs) is distinct from 'array' then raise exception 'Invalid references'; end if;
 if jsonb_array_length(p_refs)>20 then raise exception 'Too many references'; end if;
 if (select count(*) from public.discussion_comments where room_id=p_room and user_id=auth.uid())>=50 then raise exception 'Comment limit'; end if;
 insert into public.discussion_comments(room_id,note_id,user_id,kind,body) values(p_room,p_note,auth.uid(),p_kind,trim(p_body)) returning id into cid;
 for item in select value from jsonb_array_elements(p_refs) loop
 insert into public.discussion_comment_refs values(p_room,cid,item->>'sourceId',(item->>'sourceVersion')::integer,item->>'segmentId') on conflict do nothing;
 end loop;
 return cid;
end; $$;
create function public.read_discussion_comments(p_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare own boolean:=public.question_board_owner(p_room);
begin
 if not own and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 if not own and not public.inquiry_sharing_allowed(p_room) then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'noteId',c.note_id,'kind',c.kind,'body',c.body,'published',c.published,'mine',c.user_id=auth.uid(),'refs',coalesce((select jsonb_agg(jsonb_build_object('sourceId',r.source_id,'sourceVersion',r.source_version,'segmentId',r.segment_id,'title',s.title,'position',s.position,'kind',s.kind,'text',s.body)) from public.discussion_comment_refs r join public.source_segments s using(source_id,source_version,segment_id) where r.room_id=c.room_id and r.comment_id=c.id),'[]'::jsonb)) order by c.created_at,c.id) from public.discussion_comments c join public.questions q on q.room_id=c.room_id and q.id=c.note_id where c.room_id=p_room and (own or (q.published and (c.published or c.user_id=auth.uid())))),'[]'::jsonb);
end; $$;
create function public.moderate_discussion_comment(p_room uuid,p_comment uuid,p_published boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room for update;
 update public.discussion_comments set published=p_published where room_id=p_room and id=p_comment;
 if not found then raise exception 'Comment not found'; end if;
end; $$;
create function public.delete_discussion_comment(p_room uuid,p_comment uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 delete from public.discussion_comments where room_id=p_room and id=p_comment and (public.question_board_owner(p_room) or user_id=auth.uid());
 if not found then raise exception 'Comment not found'; end if;
end; $$;
revoke all on function public.submit_discussion_comment(uuid,uuid,text,text,jsonb),public.read_discussion_comments(uuid),public.moderate_discussion_comment(uuid,uuid,boolean),public.delete_discussion_comment(uuid,uuid) from public,anon,authenticated;
grant execute on function public.submit_discussion_comment(uuid,uuid,text,text,jsonb),public.read_discussion_comments(uuid),public.moderate_discussion_comment(uuid,uuid,boolean),public.delete_discussion_comment(uuid,uuid) to authenticated;
commit;
