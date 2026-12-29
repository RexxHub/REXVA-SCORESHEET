-- Run once in Supabase > SQL Editor. Adds one table; changes nothing else.
create table if not exists ss_releases(
  class_name text not null, session text not null, term text not null,
  published_at timestamptz not null default now(),
  primary key (class_name, session, term));
alter table ss_releases enable row level security;
drop policy if exists ssr_admin on ss_releases;
create policy ssr_admin on ss_releases for all using (is_admin()) with check (is_admin());
