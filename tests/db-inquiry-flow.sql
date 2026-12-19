begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ declare a jsonb; b jsonb; begin
 a:=public.create_classroom_with_mode('Flow A','CI','Social','history','T001',45);
 b:=public.create_classroom_with_mode('Flow B','CI','Social','history','T002',45);
 perform set_config('ci.room',a->>'room_id',true);
 perform set_config('ci.code',a->>'join_code',true);
 perform set_config('ci.other',b->>'room_id',true);
 perform public.start_initial_thinking((a->>'room_id')::uuid,'Prompt');
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select public.join_classroom(current_setting('ci.code')::uuid);
select public.save_initial_thought(current_setting('ci.room')::uuid,'A','Reason','','[]');
do $$ begin
 begin perform public.read_question_board(current_setting('ci.other')::uuid); raise exception 'Unexpected access'; exception when raise_exception then if sqlerrm<>'Access denied' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.begin_inquiry_discussion(current_setting('ci.room')::uuid);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select set_config('ci.note',public.submit_question_with_refs(current_setting('ci.room')::uuid,'A note','疑問','','[]')::text,true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.moderate_question(current_setting('ci.room')::uuid,current_setting('ci.note')::uuid,'未分類',true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.join_classroom(current_setting('ci.code')::uuid);
select set_config('ci.comment',public.submit_discussion_comment(current_setting('ci.room')::uuid,current_setting('ci.note')::uuid,'根拠を尋ねる','B comment','[]')::text,true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 if jsonb_array_length(public.read_discussion_comments(current_setting('ci.room')::uuid))<>0 then raise exception 'Unpublished comment leaked'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.moderate_discussion_comment(current_setting('ci.room')::uuid,current_setting('ci.comment')::uuid,true);
select public.set_reflection_phase(current_setting('ci.room')::uuid,false);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 if jsonb_array_length(public.read_discussion_comments(current_setting('ci.room')::uuid))<>1 then raise exception 'Published comment missing'; end if;
end $$;
select public.save_reflection(current_setting('ci.room')::uuid,'修正','A final','Reason','','','[]');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.save_reflection(current_setting('ci.room')::uuid,'初期記録なし','B final','Reason','','','[]');
do $$ declare d jsonb:=public.read_reflections(current_setting('ci.room')::uuid); begin
 if jsonb_array_length(d->'records')<>1 or d->'records'->0->>'thought' is distinct from 'B final' then raise exception 'Peer reflection leaked'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if jsonb_array_length(public.read_reflections(current_setting('ci.room')::uuid)->'records')<>2 then raise exception 'Teacher reflection missing'; end if;
end $$;
select public.set_reflection_phase(current_setting('ci.room')::uuid,true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 begin perform public.save_reflection(current_setting('ci.room')::uuid,'修正','Late','Reason','','','[]'); raise exception 'Unexpected write'; exception when raise_exception then if sqlerrm<>'Reflection closed' then raise; end if; end;
end $$;
rollback;
