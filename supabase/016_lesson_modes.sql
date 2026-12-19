begin;
alter table public.rooms add column lesson_mode text not null default 'travel' check (lesson_mode in ('travel','history','free'));
alter table public.rooms add column inquiry_topic text;
alter table public.rooms add column lesson_minutes integer not null default 45 check (lesson_minutes in (45,90,135));
alter table public.rooms add constraint rooms_topic_mode_check check (
 (lesson_mode='history' and inquiry_topic is not null and inquiry_topic ~ '^(T00[1-9]|T0[1-5][0-9]|T06[0-6]|T001-shinbashi|T002-takanawa)$')
 or (lesson_mode in ('travel','free') and inquiry_topic is null)
);
create function public.create_classroom_with_mode(p_title text,p_class text,p_subject text,p_mode text,p_topic text,p_minutes integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.rooms; pid uuid;
begin
 if not exists(select 1 from public.teachers where user_id=auth.uid()) then raise exception 'Teacher access required'; end if;
 insert into public.rooms(owner_id,title,class_name,subject_name,lesson_mode,inquiry_topic,lesson_minutes)
 values(auth.uid(),trim(p_title),trim(p_class),trim(p_subject),p_mode,p_topic,p_minutes) returning * into r;
 if r.lesson_mode='travel' then
 insert into public.polls(room_id,prompt,options) values(r.id,'新橋から神戸まで、汽車で何日かかるかな？',array['1日以内','2〜3日','1週間くらい','2週間以上']) returning id into pid;
 end if;
 return jsonb_build_object('room_id',r.id,'join_code',r.join_code,'poll_id',pid,'mode',r.lesson_mode,'topic',r.inquiry_topic,'minutes',r.lesson_minutes);
end; $$;
create function public.read_lesson_mode(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.question_board_owner(p_room) and not public.question_board_member(p_room) then raise exception 'Access denied'; end if;
 return (select jsonb_build_object('mode',r.lesson_mode,'topic',r.inquiry_topic,'minutes',r.lesson_minutes) from public.rooms r where r.id=p_room);
end; $$;
revoke all on function public.create_classroom_with_mode(text,text,text,text,text,integer),public.read_lesson_mode(uuid) from public,anon,authenticated;
grant execute on function public.create_classroom_with_mode(text,text,text,text,text,integer),public.read_lesson_mode(uuid) to authenticated;
commit;
