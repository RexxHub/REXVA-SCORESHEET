-- Run once, after ss_students.sql and publish_results.sql. Adds scoresheet tables only.
create table if not exists ss_school(id int primary key default 1 check (id=1), data jsonb not null default '{}');
create table if not exists ss_classes(id uuid primary key default gen_random_uuid(), name text not null unique, data jsonb not null default '{}');
create table if not exists ss_assignments(class_id uuid references ss_classes on delete cascade, subject text, teacher_id uuid references profiles(id) on delete cascade, primary key(class_id,subject));
create table if not exists ss_scores(class_id uuid references ss_classes on delete cascade, period text, student_id bigint references ss_students on delete cascade,
  subject text, comp text, value numeric not null check (value>=0), primary key(class_id,period,student_id,subject,comp));
create or replace function ss_staff() returns boolean language sql security definer stable set search_path=public as
$$ select exists(select 1 from profiles where id=auth.uid() and role in ('admin','teacher') and status='approved') $$;
create or replace function ss_teaches(cid uuid, subj text) returns boolean language sql security definer stable set search_path=public as
$$ select ss_staff() and exists(select 1 from ss_assignments where teacher_id=auth.uid() and class_id=cid and (subj is null or subject=subj)) $$;
do $$ declare t text; begin
  foreach t in array array['ss_school','ss_classes','ss_assignments','ss_scores'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t||'_admin', t);
    execute format('create policy %I on %I for all using (is_admin()) with check (is_admin())', t||'_admin', t);
  end loop; end $$;
drop policy if exists ssc_read on ss_school; create policy ssc_read on ss_school for select using (ss_staff());
drop policy if exists sscl_read on ss_classes; create policy sscl_read on ss_classes for select using (ss_teaches(id,null));
drop policy if exists ssa_read on ss_assignments; create policy ssa_read on ss_assignments for select using (teacher_id=auth.uid() and ss_staff());
drop policy if exists sss_teacher on ss_students; create policy sss_teacher on ss_students for select using
  (active and exists(select 1 from ss_classes c where c.name=ss_students.class_name and ss_teaches(c.id,null)));
drop policy if exists ssm_teacher on ss_scores; create policy ssm_teacher on ss_scores for all using (ss_teaches(class_id,subject)) with check (ss_teaches(class_id,subject));
