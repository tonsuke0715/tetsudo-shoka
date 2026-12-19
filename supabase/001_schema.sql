begin;
create table public.rooms (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(title) between 1 and 100),
 join_code uuid not null unique default gen_random_uuid(),
 active boolean not null default true,
 expires_at timestamptz not null default (now()+interval '8 hours'),
 created_at timestamptz not null default now()
);
create table public.members (
 room_id uuid references public.rooms(id) on delete cascade,
 user_id uuid references auth.users(id) on delete cascade,
 primary key(room_id,user_id)
);
create table public.polls (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.rooms(id) on delete cascade,
 prompt text not null check(char_length(prompt) between 1 and 500),
 options text[] not null check(cardinality(options) between 2 and 8),
 accepting boolean not null default true,
 published boolean not null default false
);
create table public.votes (
 poll_id uuid references public.polls(id) on delete cascade,
 user_id uuid references auth.users(id) on delete cascade,
 choice integer not null check(choice between 1 and 8),
 primary key(poll_id,user_id)
);
create table public.questions (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.rooms(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 500),
 source text not null check(char_length(source)<=200),
 category text not null default '未分類',
 created_at timestamptz not null default now()
);
alter table public.rooms enable row level security;
alter table public.members enable row level security;
alter table public.polls enable row level security;
alter table public.votes enable row level security;
alter table public.questions enable row level security;
revoke all on public.rooms,public.members,public.polls,public.votes,public.questions from public,anon,authenticated;
-- Deny direct client access until audited RPC functions and policies are installed.
commit;
select tablename,rowsecurity from pg_tables where schemaname='public' and tablename in ('rooms','members','polls','votes','questions') order by tablename;