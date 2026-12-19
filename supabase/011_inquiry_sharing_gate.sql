begin;
create function public.inquiry_sharing_allowed(p_room uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.inquiry_sessions where room_id=p_room and discussion_at is null);
$$;
revoke all on function public.inquiry_sharing_allowed(uuid) from public,anon,authenticated;
create or replace function public.read_question_board(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner_access boolean:=public.question_board_owner(p_room);
begin
 if not owner_access and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return jsonb_build_object('categories',coalesce((select jsonb_agg(jsonb_build_object('name',name,'color',color) order by created_at,name) from public.question_categories where room_id=p_room),'[]'::jsonb),
 'notes',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'body',q.body,'kind',q.kind,'source',q.source,'category',q.category,'published',q.published,'mine',q.user_id=auth.uid(),'created_at',q.created_at) order by q.created_at,q.id) from public.questions q where q.room_id=p_room and (owner_access or (q.published and public.inquiry_sharing_allowed(p_room)) or q.user_id=auth.uid())),'[]'::jsonb));
end; $$;
create or replace function public.read_question_source_refs(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner_access boolean:=public.question_board_owner(p_room);
begin
 if not owner_access and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('noteId',r.note_id,'sourceId',r.source_id,'sourceVersion',r.source_version,'segmentId',r.segment_id,'role',r.role,'title',s.title,'position',s.position,'kind',s.kind,'text',s.body) order by r.note_id,r.source_id,r.source_version,r.segment_id,r.role)
 from public.question_source_refs r join public.questions q on q.room_id=r.room_id and q.id=r.note_id
 join public.source_segments s on s.source_id=r.source_id and s.source_version=r.source_version and s.segment_id=r.segment_id
 where r.room_id=p_room and (owner_access or (q.published and public.inquiry_sharing_allowed(p_room)) or q.user_id=auth.uid())),'[]'::jsonb);
end; $$;
create or replace function public.read_canvas(p_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 if not public.question_board_owner(p_room) and not public.inquiry_sharing_allowed(p_room) then return jsonb_build_object('positions','[]'::jsonb,'links','[]'::jsonb,'groups','[]'::jsonb); end if;
 return jsonb_build_object(
 'positions',coalesce((select jsonb_agg(to_jsonb(p)-'room_id') from public.canvas_positions p join public.questions q on q.id=p.note_id where p.room_id=p_room and q.published),'[]'::jsonb),
 'links',coalesce((select jsonb_agg(to_jsonb(l)-'room_id') from public.canvas_links l join public.questions a on a.id=l.a join public.questions b on b.id=l.b where l.room_id=p_room and a.published and b.published),'[]'::jsonb),
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'inquiry',g.inquiry,'notes',(select jsonb_agg(m.note_id order by m.note_id) from public.canvas_group_notes m where m.group_id=g.id))) from public.canvas_groups g where g.room_id=p_room and exists(select 1 from public.canvas_group_notes m where m.group_id=g.id) and not exists(select 1 from public.canvas_group_notes m join public.questions q on q.id=m.note_id where m.group_id=g.id and not q.published)),'[]'::jsonb));
end; $$;
create or replace function public.poll_results(p_poll uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.polls; teacher boolean;
begin
 select q.* into p from public.polls q join public.rooms r on r.id=q.room_id where q.id=p_poll and r.active and r.expires_at>now() and (r.owner_id=auth.uid() or exists(select 1 from public.members m where m.room_id=r.id and m.user_id=auth.uid()));
 if not found then raise exception 'Access denied'; end if;
 select exists(select 1 from public.rooms r join public.teachers t on t.user_id=r.owner_id where r.id=p.room_id and r.owner_id=auth.uid()) into teacher;
 return jsonb_build_object('prompt',p.prompt,'options',p.options,'accepting',p.accepting,'published',p.published and (teacher or public.inquiry_sharing_allowed(p.room_id)),'my_choice',(select choice from public.votes where poll_id=p.id and user_id=auth.uid()),'counts',case when teacher or (p.published and public.inquiry_sharing_allowed(p.room_id)) then (select jsonb_agg((select count(*) from public.votes v where v.poll_id=p.id and v.choice=i) order by i) from generate_series(1,cardinality(p.options)) i) else null end);
end; $$;
commit;
