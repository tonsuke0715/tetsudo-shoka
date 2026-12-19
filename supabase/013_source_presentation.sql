begin;
alter table public.room_source_segments add column presented_at timestamptz not null default now(), add column presentation_reason text not null default '' check(char_length(presentation_reason)<=500);
-- Only administrator-reviewed segments may enter source_segments.
-- No client-side registration of unreviewed material.
create function public.list_source_candidates(p_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('sourceId',s.source_id,'sourceVersion',s.source_version,'segmentId',s.segment_id,'title',s.title,'position',s.position,'kind',s.kind,'text',s.body,'presentedAt',r.presented_at,'reason',r.presentation_reason) order by s.source_id,s.source_version,s.segment_id) from public.source_segments s left join public.room_source_segments r on r.room_id=p_room and r.source_id=s.source_id and r.source_version=s.source_version and r.segment_id=s.segment_id),'[]'::jsonb);
end; $$;
create function public.present_source_segment(p_room uuid,p_source text,p_version integer,p_segment text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room and active and expires_at>now() for update;
 if not found then raise exception 'Room closed'; end if;
 insert into public.room_source_segments(room_id,source_id,source_version,segment_id,presentation_reason) values(p_room,p_source,p_version,p_segment,coalesce(trim(p_reason),'')) on conflict do nothing;
end; $$;
create or replace function public.read_presented_sources(p_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('sourceId',s.source_id,'sourceVersion',s.source_version,'segmentId',s.segment_id,'title',s.title,'position',s.position,'kind',s.kind,'text',s.body,'presentedAt',r.presented_at) order by r.presented_at,s.source_id,s.source_version,s.segment_id) from public.room_source_segments r join public.source_segments s using(source_id,source_version,segment_id) where r.room_id=p_room),'[]'::jsonb);
end; $$;
revoke all on function public.list_source_candidates(uuid),public.present_source_segment(uuid,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.list_source_candidates(uuid),public.present_source_segment(uuid,text,integer,text,text) to authenticated;
commit;
