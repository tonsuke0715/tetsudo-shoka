begin;
alter table public.questions add column if not exists kind text not null default '疑問' check(kind in ('疑問','気づき'));
alter table public.questions add column if not exists published boolean not null default false;
create table public.question_categories (
 room_id uuid not null references public.rooms(id) on delete cascade,
 name text not null check(char_length(trim(name)) between 1 and 60),
 created_at timestamptz not null default now(),
 primary key(room_id,name)
);
alter table public.question_categories enable row level security;
revoke all on public.question_categories from public,anon,authenticated;
create function public.question_board_owner(p_room uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.rooms r join public.teachers t on t.user_id=r.owner_id where r.id=p_room and r.owner_id=auth.uid());
$$;
create function public.question_board_member(p_room uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.rooms r join public.members m on m.room_id=r.id where r.id=p_room and m.user_id=auth.uid() and r.active and r.expires_at>now());
$$;
create function public.submit_question(p_room uuid,p_body text,p_kind text,p_source text) returns uuid
language plpgsql security definer set search_path='' as $$
declare q uuid;
begin
 perform 1 from public.rooms r where r.id=p_room and r.active and r.expires_at>now() for update;
 if not found or not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 if (select count(*) from public.questions where room_id=p_room and user_id=auth.uid())>=50 then raise exception '投稿上限に達しました'; end if;
 insert into public.questions(room_id,user_id,body,kind,source,category,published)
 values(p_room,auth.uid(),trim(p_body),p_kind,coalesce(trim(p_source),''),'未分類',false) returning id into q;
 return q;
end; $$;
create function public.read_question_board(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner_access boolean:=public.question_board_owner(p_room);
begin
 if not owner_access and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return jsonb_build_object('categories',coalesce((select jsonb_agg(name order by created_at,name) from public.question_categories where room_id=p_room),'[]'::jsonb),
 'notes',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'body',q.body,'kind',q.kind,'source',q.source,'category',q.category,'published',q.published,'mine',q.user_id=auth.uid(),'created_at',q.created_at) order by q.created_at,q.id) from public.questions q where q.room_id=p_room and (owner_access or q.published or q.user_id=auth.uid())),'[]'::jsonb));
end; $$;
create function public.add_question_category(p_room uuid,p_name text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 if trim(p_name)='未分類' then raise exception 'Reserved category'; end if;
 perform 1 from public.rooms where id=p_room for update;
 if (select count(*) from public.question_categories where room_id=p_room)>=30 then raise exception '分類上限に達しました'; end if;
 insert into public.question_categories(room_id,name) values(p_room,trim(p_name)) on conflict do nothing;
end; $$;
create function public.moderate_question(p_room uuid,p_note uuid,p_category text,p_published boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 if p_category is null or (p_category<>'未分類' and not exists(select 1 from public.question_categories where room_id=p_room and name=p_category)) then raise exception 'Invalid category'; end if;
 update public.questions set category=p_category,published=p_published where id=p_note and room_id=p_room;
 if not found then raise exception 'Question not found'; end if;
end; $$;
create function public.delete_question(p_room uuid,p_note uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if public.question_board_owner(p_room) then
  delete from public.questions where room_id=p_room and id=p_note;
 elsif public.question_board_member(p_room) then
  delete from public.questions where room_id=p_room and id=p_note and user_id=auth.uid();
 else
  raise exception 'Access denied';
 end if;
 if not found then raise exception 'Question not found'; end if;
end; $$;
revoke all on function public.question_board_owner(uuid),public.question_board_member(uuid),public.submit_question(uuid,text,text,text),public.read_question_board(uuid),public.add_question_category(uuid,text),public.moderate_question(uuid,uuid,text,boolean),public.delete_question(uuid,uuid) from public,anon,authenticated;
grant execute on function public.submit_question(uuid,text,text,text),public.read_question_board(uuid),public.add_question_category(uuid,text),public.moderate_question(uuid,uuid,text,boolean),public.delete_question(uuid,uuid) to authenticated;
commit;
select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname in ('submit_question','read_question_board','add_question_category','moderate_question','delete_question') order by proname;
