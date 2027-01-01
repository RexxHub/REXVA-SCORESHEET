-- Run once, after ss_features.sql.
create table if not exists ss_maintenance(id int primary key default 1 check (id=1), down boolean not null default false);
insert into ss_maintenance(id) values (1) on conflict do nothing;
alter table ss_maintenance enable row level security;
create or replace function ss_is_down() returns boolean language sql security definer stable set search_path=public as $$ select down from ss_maintenance where id=1 $$;
grant execute on function ss_is_down() to anon, authenticated;
create or replace function ss_set_maintenance(turn_on boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  update ss_maintenance set down = turn_on where id=1;
  if turn_on then revoke execute on function ss_parent_results(), ss_parent_extras() from authenticated;
  else grant execute on function ss_parent_results(), ss_parent_extras() to authenticated; end if;
end $$;
revoke all on function ss_set_maintenance(boolean) from public, anon;
grant execute on function ss_set_maintenance(boolean) to authenticated;
do $$ declare t text; begin
  foreach t in array array['ss_school','ss_classes','ss_students','ss_scores','ss_assignments','ss_records','ss_releases'] loop
    execute format('drop policy if exists %I on %I', t||'_down', t);
    execute format('create policy %I on %I as restrictive for all using (not ss_is_down() or is_admin()) with check (not ss_is_down() or is_admin())', t||'_down', t);
  end loop; end $$;
