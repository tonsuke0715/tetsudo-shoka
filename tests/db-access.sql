-- Disposable CI database only.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
declare r jsonb; t jsonb;
begin
 r:=public.create_classroom_with_mode('CI history','CI','Social','history','T001-shinbashi',45);
 perform set_config('ci.room',r->>'room_id',true);
 perform set_config('ci.code',r->>'join_code',true);
 if r->>'poll_id' is not null then raise exception 'Unexpected history poll'; end if;
 t:=public.read_lesson_mode((r->>'room_id')::uuid);
 if t->>'topic' is distinct from 'T001-shinbashi' then raise exception 'Topic mismatch'; end if;
 r:=public.create_classroom_with_mode('CI travel','CI','Social','travel',null,45);
 if r->>'poll_id' is null then raise exception 'Missing travel poll'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select public.join_classroom(current_setting('ci.code')::uuid);
do $$
begin
 if public.read_lesson_mode(current_setting('ci.room')::uuid)->>'mode' is distinct from 'history' then raise exception 'Member read failed'; end if;
 begin
 perform public.create_classroom_with_mode('Unauthorized','CI','Social','free',null,45);
 raise exception 'Unexpected authorization';
 exception when raise_exception then
 if sqlerrm <> 'Teacher access required' then raise; end if;
 end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin
 begin
 perform public.read_lesson_mode(current_setting('ci.room')::uuid);
 raise exception 'Unexpected authorization';
 exception when raise_exception then
 if sqlerrm <> 'Access denied' then raise; end if;
 end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.end_my_classroom(current_setting('ci.room')::uuid);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 begin
 perform public.read_lesson_mode(current_setting('ci.room')::uuid);
 raise exception 'Unexpected authorization';
 exception when raise_exception then
 if sqlerrm <> 'Access denied' then raise; end if;
 end;
end $$;
rollback;
