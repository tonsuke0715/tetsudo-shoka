begin;
alter table public.questions add constraint questions_room_id_id_unique unique(room_id,id);
create table public.canvas_positions (
 room_id uuid not null, note_id uuid not null,
 x integer not null check(x between 0 and 20000), y integer not null check(y between 0 and 20000),
 primary key(room_id,note_id), foreign key(room_id,note_id) references public.questions(room_id,id) on delete cascade
);
create table public.canvas_links (
 id uuid primary key default gen_random_uuid(), room_id uuid not null,
 a uuid not null,b uuid not null, kind text not null check(kind in ('関連','対立','原因・結果','問い・仮説')),
 check(a<>b), unique(room_id,a,b,kind),
 foreign key(room_id,a) references public.questions(room_id,id) on delete cascade,
 foreign key(room_id,b) references public.questions(room_id,id) on delete cascade
);
create table public.canvas_groups (
 id uuid primary key default gen_random_uuid(), room_id uuid not null references public.rooms(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 100),
 inquiry text check(char_length(trim(inquiry)) between 1 and 500), unique(room_id,id)
);
create table public.canvas_group_notes (
 room_id uuid not null,group_id uuid not null,note_id uuid not null,
 primary key(room_id,group_id,note_id), unique(room_id,note_id),
 foreign key(room_id,group_id) references public.canvas_groups(room_id,id) on delete cascade,
 foreign key(room_id,note_id) references public.questions(room_id,id) on delete cascade
);
alter table public.canvas_positions enable row level security;
alter table public.canvas_links enable row level security;
alter table public.canvas_groups enable row level security;
alter table public.canvas_group_notes enable row level security;
revoke all on public.canvas_positions,public.canvas_links,public.canvas_groups,public.canvas_group_notes from public,anon,authenticated;
create function public.read_canvas(p_room uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return jsonb_build_object(
 'positions',coalesce((select jsonb_agg(to_jsonb(p)-'room_id') from public.canvas_positions p join public.questions q on q.id=p.note_id where p.room_id=p_room and q.published),'[]'::jsonb),
 'links',coalesce((select jsonb_agg(to_jsonb(l)-'room_id') from public.canvas_links l join public.questions a on a.id=l.a join public.questions b on b.id=l.b where l.room_id=p_room and a.published and b.published),'[]'::jsonb),
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'inquiry',g.inquiry,'notes',(select jsonb_agg(m.note_id order by m.note_id) from public.canvas_group_notes m where m.group_id=g.id))) from public.canvas_groups g where g.room_id=p_room and exists(select 1 from public.canvas_group_notes m where m.group_id=g.id) and not exists(select 1 from public.canvas_group_notes m join public.questions q on q.id=m.note_id where m.group_id=g.id and not q.published)),'[]'::jsonb));
end; $$;
create function public.move_canvas_notes(p_room uuid,p_positions jsonb) returns void language plpgsql security definer set search_path='' as $$
declare item record;
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room for update;
 if jsonb_typeof(p_positions) is distinct from 'array' or jsonb_array_length(p_positions)>500 then raise exception 'Invalid positions'; end if;
 for item in select * from jsonb_to_recordset(p_positions) as t(note_id uuid,x integer,y integer) loop
 if not exists(select 1 from public.questions where room_id=p_room and id=item.note_id and published) then raise exception 'Invalid note'; end if;
 insert into public.canvas_positions values(p_room,item.note_id,item.x,item.y) on conflict(room_id,note_id) do update set x=excluded.x,y=excluded.y;
 end loop;
end; $$;
create function public.add_canvas_link(p_room uuid,p_a uuid,p_b uuid,p_kind text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room for update;
 if (select count(*) from public.questions where room_id=p_room and id in(p_a,p_b) and published)<>2 then raise exception 'Invalid notes'; end if;
 if (select count(*) from public.canvas_links where room_id=p_room)>=2000 then raise exception 'Link limit'; end if;
 insert into public.canvas_links(room_id,a,b,kind) values(p_room,p_a,p_b,p_kind) on conflict do nothing;
end; $$;
create function public.remove_canvas_link(p_room uuid,p_link uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 delete from public.canvas_links where room_id=p_room and id=p_link;
end; $$;
create function public.create_canvas_group(p_room uuid,p_title text,p_notes uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare gid uuid;
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room for update;
 if p_notes is null or cardinality(p_notes) not between 2 and 100 or (select count(*) from public.questions where room_id=p_room and id=any(p_notes) and published)<>cardinality(p_notes) then raise exception 'Invalid notes'; end if;
 insert into public.canvas_groups(room_id,title) values(p_room,trim(p_title)) returning id into gid;
 insert into public.canvas_group_notes select p_room,gid,n from unnest(p_notes) as u(n);
 return gid;
end; $$;
create function public.edit_canvas_group(p_room uuid,p_group uuid,p_title text,p_inquiry text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 update public.canvas_groups set title=trim(p_title),inquiry=nullif(trim(p_inquiry),'') where room_id=p_room and id=p_group;
 if not found then raise exception 'Group not found'; end if;
end; $$;
create function public.remove_canvas_group(p_room uuid,p_group uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 delete from public.canvas_groups where room_id=p_room and id=p_group;
end; $$;
revoke all on function public.read_canvas(uuid),public.move_canvas_notes(uuid,jsonb),public.add_canvas_link(uuid,uuid,uuid,text),public.remove_canvas_link(uuid,uuid),public.create_canvas_group(uuid,text,uuid[]),public.edit_canvas_group(uuid,uuid,text,text),public.remove_canvas_group(uuid,uuid) from public,anon,authenticated;
grant execute on function public.read_canvas(uuid),public.move_canvas_notes(uuid,jsonb),public.add_canvas_link(uuid,uuid,uuid,text),public.remove_canvas_link(uuid,uuid),public.create_canvas_group(uuid,text,uuid[]),public.edit_canvas_group(uuid,uuid,text,text),public.remove_canvas_group(uuid,uuid) to authenticated;
commit;
