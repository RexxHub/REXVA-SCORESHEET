-- Run once in Supabase > SQL Editor, after schema.sql and upgrade_parent_portal.sql. Adds scoresheet students only.
create table if not exists ss_students(
  id bigint generated always as identity primary key,
  login_id text not null check (length(login_id) between 4 and 40),
  name text not null check (length(name) between 1 and 80),
  sex text not null default 'M' check (sex in ('M','F')),
  class_name text not null check (length(class_name) between 1 and 40),
  active boolean not null default true,
  created_at timestamptz not null default now());
create unique index if not exists ss_students_login on ss_students (norm_id(login_id));
alter table ss_students enable row level security;
drop policy if exists sss_admin on ss_students;
create policy sss_admin on ss_students for all using (is_admin()) with check (is_admin());

-- New Login ID for one student. Parents already approved for the old ID are approved for the new one.
create or replace function ss_reissue(sid bigint, new_id text) returns void language plpgsql security definer set search_path=public as $$
declare old_key text;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  select norm_id(login_id) into old_key from ss_students where id = sid;
  update ss_students set login_id = new_id where id = sid;
  insert into parent_links(parent_id, student_key, student_id_typed, child_name, relation, status, decided_at)
    select parent_id, norm_id(new_id), new_id, child_name, relation, status, decided_at
    from parent_links where student_key = old_key and status = 'approved'
    on conflict (parent_id, student_key) do nothing;
end $$;
revoke all on function ss_reissue(bigint, text) from public, anon;
grant execute on function ss_reissue(bigint, text) to authenticated;
