-- Run once. Promotion with history and undo.
create table if not exists ss_promotions(id bigint generated always as identity primary key, from_class text not null, to_class text not null,
  moved bigint[] not null, undone boolean not null default false, created_at timestamptz not null default now());
alter table ss_promotions enable row level security;
drop policy if exists ssp_admin on ss_promotions; create policy ssp_admin on ss_promotions for all using (is_admin()) with check (is_admin());

create or replace function ss_promote(p_from text, p_to text, p_ids bigint[]) returns int language plpgsql security definer set search_path=public as $$
declare done bigint[];
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if p_to = p_from or (p_to <> 'GRADUATED' and not exists(select 1 from ss_classes where name=p_to)) then raise exception 'Choose a valid next class'; end if;
  with u as (update ss_students set class_name=p_to where id=any(p_ids) and class_name=p_from and active returning id) select array_agg(id) into done from u;
  if done is null or cardinality(done) <> cardinality(p_ids) then raise exception 'The class list has changed. Reload and try again.'; end if;
  insert into ss_promotions(from_class,to_class,moved) values (p_from,p_to,done);
  return cardinality(done);
end $$;

create or replace function ss_undo_promotion() returns text language plpgsql security definer set search_path=public as $$
declare p ss_promotions;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  select * into p from ss_promotions where not undone order by id desc limit 1 for update;
  if p.id is null then raise exception 'Nothing to undo'; end if;
  if exists(select 1 from ss_scores s join ss_classes c on c.id=s.class_id where c.name=p.to_class and s.student_id=any(p.moved)) then
    raise exception 'Marks already exist in the new class, so this cannot be undone'; end if;
  update ss_students set class_name=p.from_class where id=any(p.moved) and class_name=p.to_class;
  update ss_promotions set undone=true where id=p.id;
  return p.from_class || ' to ' || p.to_class;
end $$;
revoke all on function ss_promote(text,text,bigint[]), ss_undo_promotion() from public, anon;
grant execute on function ss_promote(text,text,bigint[]), ss_undo_promotion() to authenticated;
