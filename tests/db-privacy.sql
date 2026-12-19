begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
insert into public.source_segments values ('S999',1,'S999-A','CI fixture','1','要約','Synthetic source');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ declare r jsonb; begin
 r:=public.create_classroom_with_mode('Privacy CI','CI','Social','history','T001',45);
 perform set_config('ci.room',r->>'room_id',true);
 perform set_config('ci.code',r->>'join_code',true);
 perform public.start_initial_thinking((r->>'room_id')::uuid,'CI prompt');
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select public.join_classroom(current_setting('ci.code')::uuid);
select public.save_initial_thought(current_setting('ci.room')::uuid,'A private','A reason','','[]');
do $$ declare r uuid:=current_setting('ci.room')::uuid; begin
 if jsonb_array_length(public.read_presented_sources(r))<>0 then raise exception 'Unpresented source leaked'; end if;
 begin perform public.list_source_candidates(r); raise exception 'Unexpected access'; exception when raise_exception then if sqlerrm<>'Access denied' then raise; end if; end;
 begin perform public.read_learning_analysis(r); raise exception 'Unexpected access'; exception when raise_exception then if sqlerrm<>'Access denied' then raise; end if; end;
 begin perform public.save_initial_thought(r,'Invalid','Invalid','','[{"sourceId":"S999","sourceVersion":1,"segmentId":"S999-A"}]'); raise exception 'Unpresented reference accepted'; exception when foreign_key_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.join_classroom(current_setting('ci.code')::uuid);
select public.save_initial_thought(current_setting('ci.room')::uuid,'B private','B reason','','[]');
do $$ declare d jsonb:=public.read_initial_thinking(current_setting('ci.room')::uuid); begin
 if jsonb_array_length(d->'records')<>1 or d->'records'->0->>'hypothesis' is distinct from 'B private' then raise exception 'Peer thought leaked'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ declare r uuid:=current_setting('ci.room')::uuid; begin
 if jsonb_array_length(public.read_initial_thinking(r)->'records')<>2 then raise exception 'Teacher records missing'; end if;
 if jsonb_array_length(public.read_learning_analysis(r)->'records')<>2 then raise exception 'Teacher analysis missing'; end if;
 perform public.present_source_segment(r,'S999',1,'S999-A','CI');
 perform public.begin_inquiry_discussion(r);
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ declare r uuid:=current_setting('ci.room')::uuid; begin
 if jsonb_array_length(public.read_presented_sources(r))<>1 then raise exception 'Presented source missing'; end if;
 if public.read_initial_thinking(r)->'records'->0->>'hypothesis' is distinct from 'A private' or jsonb_array_length(public.read_initial_thinking(r)->'records')<>1 then raise exception 'Private record changed or leaked'; end if;
 begin perform public.save_initial_thought(r,'Late','Late','','[]'); raise exception 'Unexpected write'; exception when raise_exception then if sqlerrm<>'Initial thinking closed' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.end_my_classroom(current_setting('ci.room')::uuid);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 begin perform public.save_initial_thought(current_setting('ci.room')::uuid,'Closed','Closed','','[]'); raise exception 'Unexpected write'; exception when raise_exception then if sqlerrm<>'Access denied' then raise; end if; end;
end $$;
rollback;
