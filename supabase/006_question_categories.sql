begin;
alter table public.question_categories add column color text not null default '#fae7a6' check(color ~ '^#[0-9a-fA-F]{6}$');
create or replace function public.read_question_board(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner_access boolean:=public.question_board_owner(p_room);
begin
 if not owner_access and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return jsonb_build_object('categories',coalesce((select jsonb_agg(jsonb_build_object('name',name,'color',color) order by created_at,name) from public.question_categories where room_id=p_room),'[]'::jsonb),
 'notes',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'body',q.body,'kind',q.kind,'source',q.source,'category',q.category,'published',q.published,'mine',q.user_id=auth.uid(),'created_at',q.created_at) order by q.created_at,q.id) from public.questions q where q.room_id=p_room and (owner_access or q.published or q.user_id=auth.uid())),'[]'::jsonb));
end; $$;

create function public.edit_question_category(p_room uuid,p_old text,p_name text,p_color text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room for update;
 if p_name is null or trim(p_name)='未分類' then raise exception 'Invalid category'; end if;
 update public.question_categories set name=trim(p_name),color=p_color where room_id=p_room and name=p_old;
 if not found then raise exception 'Category not found'; end if;
 update public.questions set category=trim(p_name) where room_id=p_room and category=p_old;
end; $$;
create function public.remove_question_category(p_room uuid,p_name text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room for update;
 delete from public.question_categories where room_id=p_room and name=p_name;
 if not found then raise exception 'Category not found'; end if;
 update public.questions set category='未分類' where room_id=p_room and category=p_name;
end; $$;
revoke all on function public.edit_question_category(uuid,text,text,text),public.remove_question_category(uuid,text) from public,anon,authenticated;
grant execute on function public.edit_question_category(uuid,text,text,text),public.remove_question_category(uuid,text) to authenticated;
create or replace function public.moderate_question(p_room uuid,p_note uuid,p_category text,p_published boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) then raise exception 'Access denied'; end if;
 perform 1 from public.rooms where id=p_room for update;
 if p_category is null or (p_category<>'未分類' and not exists(select 1 from public.question_categories where room_id=p_room and name=p_category)) then raise exception 'Invalid category'; end if;
 update public.questions set category=p_category,published=p_published where id=p_note and room_id=p_room;
 if not found then raise exception 'Question not found'; end if;
end; $$;

commit;
