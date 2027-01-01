-- Run once, after ss_parent.sql. Adds the class teacher, class records and parent figures.
alter table ss_classes add column if not exists teacher_id uuid references profiles(id) on delete set null;
create table if not exists ss_records(class_id uuid references ss_classes on delete cascade, period text,
  student_id bigint references ss_students on delete cascade, data jsonb not null default '{}', primary key(class_id,period,student_id));
alter table ss_records enable row level security;
create or replace function ss_form(cid uuid) returns boolean language sql security definer stable set search_path=public as
$$ select ss_staff() and exists(select 1 from ss_classes where id=cid and teacher_id=auth.uid()) $$;
drop policy if exists ssr_admin on ss_records; create policy ssr_admin on ss_records for all using (is_admin()) with check (is_admin());
drop policy if exists ssr_form on ss_records; create policy ssr_form on ss_records for all using (ss_form(class_id)) with check (ss_form(class_id));
drop policy if exists sscl_form on ss_classes; create policy sscl_form on ss_classes for select using (ss_form(id));
drop policy if exists sss_form on ss_students; create policy sss_form on ss_students for select using
  (active and exists(select 1 from ss_classes c where c.name=ss_students.class_name and ss_form(c.id)));

create or replace function ss_parent_extras() returns jsonb language sql security definer stable set search_path=public as $$
 with kids as (
   select s.id sid, norm_id(s.login_id) k, c.id cid, c.data d, r.class_name, r.session, r.term, m.period
   from ss_students s join ss_scores m on m.student_id=s.id join ss_classes c on c.id=m.class_id
   join ss_releases r on r.class_name=c.name and r.session=trim(split_part(m.period,'|',1)) and r.term=upper(trim(split_part(m.period,'|',2)))
   where is_parent() and s.active and norm_id(s.login_id) in (select my_children())
   group by s.id, c.id, r.class_name, r.session, r.term, m.period),
 tot as (
   select x.cid, x.period, m.student_id, m.subject, sum(m.value) t
   from (select distinct cid, period, d from kids) x
   join ss_scores m on m.class_id=x.cid and m.period=x.period
   join ss_students s on s.id=m.student_id and s.active
   where m.comp in (select e->>'k' from jsonb_array_elements(x.d->'comps') e)
   group by x.cid, x.period, m.student_id, m.subject),
 ranked as (select cid, period, student_id, rank() over (partition by cid, period order by round(avg(t),4) desc) pos,
   count(*) over (partition by cid, period) n from tot group by cid, period, student_id)
 select coalesce(jsonb_agg(jsonb_build_object('key',k.k,'class',k.class_name,'session',k.session,'term',k.term,'ca',split_part(k.period,'|',3),
   'pos', case when coalesce((k.d->>'showPos')::boolean,false) then q.pos end, 'count', q.n,
   'stats', case when coalesce((k.d->>'showStats')::boolean,false) then
     (select jsonb_object_agg(subject, j) from (select subject, jsonb_build_object('avg',round(avg(t),1),'max',max(t),'min',min(t)) j from tot where tot.cid=k.cid and tot.period=k.period group by subject) z) end,
   'record', (select data from ss_records where class_id=k.cid and period=k.period and student_id=k.sid),
   'openDays', k.d->'openDays')), '[]')
 from kids k left join ranked q on q.cid=k.cid and q.period=k.period and q.student_id=k.sid $$;
revoke all on function ss_parent_extras() from public, anon;
grant execute on function ss_parent_extras() to authenticated;
