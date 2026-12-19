begin;
create function public.read_presented_sources(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('sourceId',s.source_id,'sourceVersion',s.source_version,'segmentId',s.segment_id,'title',s.title,'position',s.position,'kind',s.kind,'text',s.body) order by s.source_id,s.source_version,s.segment_id)
 from public.room_source_segments r join public.source_segments s using(source_id,source_version,segment_id) where r.room_id=p_room),'[]'::jsonb);
end; $$;
revoke all on function public.read_presented_sources(uuid) from public,anon,authenticated;
grant execute on function public.read_presented_sources(uuid) to authenticated;
commit;
