-- Rexx Hub Teachers Dashboard: run once in Supabase > SQL Editor > New query

create table profiles(
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  offline_username text not null default '',
  role text not null default 'teacher' check (role in ('admin','teacher')),
  status text not null default 'pending' check (status in ('pending','approved','disabled')),
  created_at timestamptz not null default now());
create table settings(key text primary key, value text not null);
create table exams(
  id bigint primary key, teacher_username text not null, title text not null, subject text,
  duration_min int, target_class text, pass_mark numeric not null default 50,
  opens_at timestamptz, closes_at timestamptz, uploaded_at timestamptz not null default now());
create table questions(
  id bigint primary key, exam_id bigint not null references exams on delete cascade,
  pos int, qtype text, qtext text, options jsonb, answer text, marks numeric);
create table attempts(
  id bigint primary key, exam_id bigint not null references exams on delete cascade,
  student_username text, student_name text, class_name text,
  started_at timestamptz, submitted_at timestamptz, score numeric, total numeric, tab_switches int default 0);
create table answers(
  attempt_id bigint not null references attempts on delete cascade,
  question_id bigint not null references questions on delete cascade,
  exam_id bigint not null references exams on delete cascade,
  response text, correct boolean, primary key(attempt_id, question_id));
create index on questions(exam_id); create index on attempts(exam_id); create index on answers(exam_id);

create function is_admin() returns boolean language sql security definer stable set search_path=public as $$
  select exists(select 1 from profiles where id=auth.uid() and role='admin' and status='approved') $$;
create function my_username() returns text language sql security definer stable set search_path=public as $$
  select lower(offline_username) from profiles where id=auth.uid() and role='teacher' and status='approved' $$;

-- every new sign-up becomes a PENDING teacher; only an admin can approve
create function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into profiles(id, full_name, offline_username)
  values(new.id, coalesce(new.raw_user_meta_data->>'full_name',''), trim(coalesce(new.raw_user_meta_data->>'offline_username','')));
  return new;
end $$;
create trigger on_signup after insert on auth.users for each row execute function handle_new_user();

alter table profiles enable row level security;  alter table settings enable row level security;
alter table exams enable row level security;     alter table questions enable row level security;
alter table attempts enable row level security;  alter table answers enable row level security;

create policy p_prof_read on profiles for select using (id=auth.uid() or is_admin());
create policy p_prof_upd  on profiles for update using (is_admin()) with check (is_admin());
create policy p_set_all   on settings for all using (is_admin()) with check (is_admin());
create policy p_exam_read on exams for select using (is_admin() or lower(teacher_username)=my_username());
create policy p_q_read    on questions for select using (exam_id in (select id from exams));
create policy p_a_read    on attempts  for select using (exam_id in (select id from exams));
create policy p_ans_read  on answers   for select using (exam_id in (select id from exams));
-- no insert/update/delete policies on exam data: the ONLY way in is import_exam(), admin only.

create function import_exam(p jsonb) returns void language plpgsql security definer set search_path=public as $$
declare e jsonb := p->'exam'; eid bigint := (p->'exam'->>'id')::bigint;
begin
  if not is_admin() then raise exception 'Only an approved admin can upload results'; end if;
  insert into exams(id,teacher_username,title,subject,duration_min,target_class,pass_mark,opens_at,closes_at,uploaded_at)
  values(eid,e->>'teacher_username',e->>'title',e->>'subject',(e->>'duration_min')::int,e->>'target_class',
         coalesce((e->>'pass_mark')::numeric,50),to_timestamp((e->>'opens_at')::bigint),to_timestamp((e->>'closes_at')::bigint),now())
  on conflict(id) do update set teacher_username=excluded.teacher_username,title=excluded.title,subject=excluded.subject,
    duration_min=excluded.duration_min,target_class=excluded.target_class,pass_mark=excluded.pass_mark,
    opens_at=excluded.opens_at,closes_at=excluded.closes_at,uploaded_at=now();

  delete from questions where exam_id=eid and id not in (select (x->>'id')::bigint from jsonb_array_elements(p->'questions') x);
  insert into questions(id,exam_id,pos,qtype,qtext,options,answer,marks)
    select id,eid,pos,qtype,qtext,options,answer,marks
    from jsonb_to_recordset(p->'questions') as x(id bigint,pos int,qtype text,qtext text,options jsonb,answer text,marks numeric)
  on conflict(id) do update set pos=excluded.pos,qtype=excluded.qtype,qtext=excluded.qtext,
    options=excluded.options,answer=excluded.answer,marks=excluded.marks;

  delete from attempts where exam_id=eid and id not in (select (x->>'id')::bigint from jsonb_array_elements(p->'attempts') x);
  insert into attempts(id,exam_id,student_username,student_name,class_name,started_at,submitted_at,score,total,tab_switches)
    select id,eid,student_username,student_name,class_name,to_timestamp(started_at),to_timestamp(submitted_at),score,total,tab_switches
    from jsonb_to_recordset(p->'attempts') as x(id bigint,student_username text,student_name text,class_name text,
      started_at bigint,submitted_at bigint,score numeric,total numeric,tab_switches int)
  on conflict(id) do update set student_username=excluded.student_username,student_name=excluded.student_name,
    class_name=excluded.class_name,started_at=excluded.started_at,submitted_at=excluded.submitted_at,
    score=excluded.score,total=excluded.total,tab_switches=excluded.tab_switches;

  delete from answers where exam_id=eid;
  insert into answers(attempt_id,question_id,exam_id,response,correct)
    select attempt_id,question_id,eid,response,correct
    from jsonb_to_recordset(p->'answers') as y(attempt_id bigint,question_id bigint,response text,correct boolean);
end $$;


-- Rexx Hub: PARENT PORTAL upgrade. Run once in Supabase > SQL Editor > New query.
-- Safe on a database that already has the Teachers Dashboard. Existing teacher data is untouched.
--
-- Security design: parents get NO direct access to exams, questions, attempts or answers.
-- They can only call parent_results(), which returns rows for children whose link the admin approved.

alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (role in ('admin','teacher','parent'));
alter table profiles add column if not exists email text;

-- "ADAOKA-7K3QD", "adaoka 7k3qd" and "adaoka7k3qd" all match the same student (same rule as the offline sign-in)
create or replace function norm_id(t text) returns text language sql immutable as
$$ select lower(regexp_replace(coalesce(t,''),'[\s-]','','g')) $$;
create index if not exists attempts_norm_student on attempts (norm_id(student_username));

create table if not exists parent_links(
  id bigint generated always as identity primary key,
  parent_id uuid not null references profiles(id) on delete cascade,
  student_key text not null check (length(student_key) between 1 and 40),
  student_id_typed text not null, child_name text not null default '', relation text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(), decided_at timestamptz,
  unique(parent_id, student_key));
alter table parent_links enable row level security;

create or replace function is_parent() returns boolean language sql security definer stable set search_path=public as
$$ select exists(select 1 from profiles where id=auth.uid() and role='parent' and status='approved') $$;
create or replace function my_children() returns setof text language sql security definer stable set search_path=public as
$$ select student_key from parent_links where parent_id=auth.uid() and status='approved' and is_parent() $$;

drop policy if exists pl_read on parent_links; drop policy if exists pl_upd on parent_links; drop policy if exists pl_del on parent_links;
create policy pl_read on parent_links for select using (parent_id=auth.uid() or is_admin());
create policy pl_upd  on parent_links for update using (is_admin()) with check (is_admin());
create policy pl_del  on parent_links for delete using (is_admin() or (parent_id=auth.uid() and status='pending'));
-- no insert policy: a parent can only ask through request_child_link(), which is capped and always 'pending'.

-- New sign-ups: teachers stay PENDING; parents are created as role 'parent' (no access until a child link is approved).
-- Nobody can sign up as admin: the role is never taken from the sign-up form.
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare m jsonb := coalesce(new.raw_user_meta_data,'{}'::jsonb); par boolean := (m->>'account_type')='parent';
begin
  insert into profiles(id, full_name, offline_username, role, status, email)
  values(new.id, left(coalesce(m->>'full_name',''),80), case when par then '' else left(trim(coalesce(m->>'offline_username','')),60) end,
         case when par then 'parent' else 'teacher' end, case when par then 'approved' else 'pending' end, new.email);
  if par and trim(coalesce(m->>'child_id','')) <> '' and norm_id(m->>'child_id') <> '' then
    insert into parent_links(parent_id, student_key, student_id_typed, child_name, relation)
    values(new.id, left(norm_id(m->>'child_id'),40), left(trim(m->>'child_id'),40), left(coalesce(m->>'child_name',''),80), left(coalesce(m->>'relation',''),30))
    on conflict do nothing;
  end if;
  return new;
end $$;

-- A parent asks to link another child. The answer never says whether the ID exists (no guessing game).
create or replace function request_child_link(sid text, cname text, rel text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_parent() then raise exception 'Only parent accounts can do this'; end if;
  if norm_id(sid) = '' or length(sid) > 40 then raise exception 'Enter the Student ID'; end if;
  if (select count(*) from parent_links where parent_id=auth.uid()) >= 8 then raise exception 'Too many children linked. Ask the school.'; end if;
  insert into parent_links(parent_id, student_key, student_id_typed, child_name, relation)
  values(auth.uid(), norm_id(sid), left(trim(sid),40), left(coalesce(cname,''),80), left(coalesce(rel,''),30)) on conflict do nothing;
end $$;

-- The ONLY way a parent reads results: approved children only, with class average and position (no other student is named).
create or replace function parent_results() returns table(student_key text, student_name text, class_name text, exam_id bigint,
  title text, subject text, pass_mark numeric, exam_date timestamptz, score numeric, total numeric, class_n bigint, class_avg numeric, pos_in_class bigint)
language sql security definer stable set search_path=public as $$
  select norm_id(m.student_username), m.student_name, m.class_name, m.exam_id, e.title, e.subject, e.pass_mark,
         coalesce(e.opens_at, m.submitted_at), m.score, m.total,
         (select count(*) from attempts x where x.exam_id=m.exam_id),
         (select round(avg(x.score/nullif(x.total,0)*100),1) from attempts x where x.exam_id=m.exam_id),
         1+(select count(*) from attempts x where x.exam_id=m.exam_id and x.score/nullif(x.total,0) > m.score/nullif(m.total,0))
  from attempts m join exams e on e.id=m.exam_id
  where is_parent() and norm_id(m.student_username) in (select my_children())
  order by 8 desc $$;

revoke all on function request_child_link(text,text,text) from public, anon;
revoke all on function parent_results() from public, anon;
grant execute on function request_child_link(text,text,text) to authenticated;
grant execute on function parent_results() to authenticated;

-- Parent: questions of an exam their child sat, with the child's answer and the correct answer (approved children only).
create or replace function parent_exam_review(eid bigint, skey text) returns table(pos int, qtype text, qtext text, options jsonb, marks numeric, response text, correct boolean, answer text)
language sql security definer stable set search_path=public as $$
  select q.pos, q.qtype, q.qtext, q.options, q.marks, an.response, coalesce(an.correct,false), split_part(q.answer,'|',1)
  from attempts a join questions q on q.exam_id=a.exam_id
  left join answers an on an.attempt_id=a.id and an.question_id=q.id
  where is_parent() and a.exam_id=eid and norm_id(a.student_username)=norm_id(skey) and norm_id(skey) in (select my_children())
  order by q.pos, q.id $$;
revoke all on function parent_exam_review(bigint,text) from public, anon;
grant execute on function parent_exam_review(bigint,text) to authenticated;

-- ===== SYNC ONLINE (offline app "Sync online" button) =====
-- Same import as the manual upload, but callable without a login by the offline app, protected by a secret sync key.
create or replace function do_import_exam(p jsonb) returns void language plpgsql security definer set search_path=public as $$
declare e jsonb := p->'exam'; eid bigint := (p->'exam'->>'id')::bigint;
begin
  insert into exams(id,teacher_username,title,subject,duration_min,target_class,pass_mark,opens_at,closes_at,uploaded_at)
  values(eid,e->>'teacher_username',e->>'title',e->>'subject',(e->>'duration_min')::int,e->>'target_class',
         coalesce((e->>'pass_mark')::numeric,50),to_timestamp((e->>'opens_at')::bigint),to_timestamp((e->>'closes_at')::bigint),now())
  on conflict(id) do update set teacher_username=excluded.teacher_username,title=excluded.title,subject=excluded.subject,
    duration_min=excluded.duration_min,target_class=excluded.target_class,pass_mark=excluded.pass_mark,
    opens_at=excluded.opens_at,closes_at=excluded.closes_at,uploaded_at=now();

  delete from questions where exam_id=eid and id not in (select (x->>'id')::bigint from jsonb_array_elements(p->'questions') x);
  insert into questions(id,exam_id,pos,qtype,qtext,options,answer,marks)
    select id,eid,pos,qtype,qtext,options,answer,marks
    from jsonb_to_recordset(p->'questions') as x(id bigint,pos int,qtype text,qtext text,options jsonb,answer text,marks numeric)
  on conflict(id) do update set pos=excluded.pos,qtype=excluded.qtype,qtext=excluded.qtext,
    options=excluded.options,answer=excluded.answer,marks=excluded.marks;

  delete from attempts where exam_id=eid and id not in (select (x->>'id')::bigint from jsonb_array_elements(p->'attempts') x);
  insert into attempts(id,exam_id,student_username,student_name,class_name,started_at,submitted_at,score,total,tab_switches)
    select id,eid,student_username,student_name,class_name,to_timestamp(started_at),to_timestamp(submitted_at),score,total,tab_switches
    from jsonb_to_recordset(p->'attempts') as x(id bigint,student_username text,student_name text,class_name text,
      started_at bigint,submitted_at bigint,score numeric,total numeric,tab_switches int)
  on conflict(id) do update set student_username=excluded.student_username,student_name=excluded.student_name,
    class_name=excluded.class_name,started_at=excluded.started_at,submitted_at=excluded.submitted_at,
    score=excluded.score,total=excluded.total,tab_switches=excluded.tab_switches;

  delete from answers where exam_id=eid;
  insert into answers(attempt_id,question_id,exam_id,response,correct)
    select attempt_id,question_id,eid,response,correct
    from jsonb_to_recordset(p->'answers') as y(attempt_id bigint,question_id bigint,response text,correct boolean);
end $$;
revoke all on function do_import_exam(jsonb) from public, anon, authenticated;

create or replace function import_exam(p jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'Only an approved admin can upload results'; end if;
  perform do_import_exam(p);
end $$;

create or replace function import_exam_sync(k text, inst text, p jsonb) returns void language plpgsql security definer set search_path=public as $$
declare h text := (select value from settings where key='sync_key_hash'); old text := (select value from settings where key='install_id');
begin
  if h is null or encode(sha256(convert_to(coalesce(k,''),'utf8')),'hex') <> h then
    perform pg_sleep(1);   -- slows down guessing
    raise exception 'Wrong sync key';
  end if;
  if old is not null and old <> inst then
    raise exception 'This exam database differs from earlier syncs (app reinstalled?). If that is expected, run in SQL Editor: delete from settings where key=''install_id'';';
  end if;
  perform do_import_exam(p);
  insert into settings(key,value) values('install_id',inst) on conflict (key) do update set value=excluded.value;
end $$;
revoke all on function import_exam_sync(text,text,jsonb) from public;
grant execute on function import_exam_sync(text,text,jsonb) to anon, authenticated;

-- ONE-TIME: choose a long secret (20+ random characters), put it here, run this line, then type the SAME secret
-- in the offline app: Admin > Sync online > Sync key. Change the text between the quotes first!
-- insert into settings(key,value) values('sync_key_hash', encode(sha256(convert_to('PUT-YOUR-LONG-SECRET-HERE','utf8')),'hex')) on conflict (key) do update set value=excluded.value;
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
-- Run once in Supabase > SQL Editor. Adds one table; changes nothing else.
create table if not exists ss_releases(
  class_name text not null, session text not null, term text not null,
  published_at timestamptz not null default now(),
  primary key (class_name, session, term));
alter table ss_releases enable row level security;
drop policy if exists ssr_admin on ss_releases;
create policy ssr_admin on ss_releases for all using (is_admin()) with check (is_admin());
-- Run once, after ss_students.sql and publish_results.sql. Adds scoresheet tables only.
create table if not exists ss_school(id int primary key default 1 check (id=1), data jsonb not null default '{}');
create table if not exists ss_classes(id uuid primary key default gen_random_uuid(), name text not null unique, data jsonb not null default '{}');
create table if not exists ss_assignments(class_id uuid references ss_classes on delete cascade, subject text, teacher_id uuid references profiles(id) on delete cascade, primary key(class_id,subject));
create table if not exists ss_scores(class_id uuid references ss_classes on delete cascade, period text, student_id bigint references ss_students on delete cascade,
  subject text, comp text, value numeric not null check (value>=0), primary key(class_id,period,student_id,subject,comp));
create or replace function ss_round_score_value() returns trigger language plpgsql set search_path=public as $$
begin
  new.value := round(new.value, 2);
  return new;
end $$;
drop trigger if exists ss_scores_round_value on ss_scores;
create trigger ss_scores_round_value before insert or update of value on ss_scores
for each row execute function ss_round_score_value();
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
-- Run once, after ss_scores.sql. Parents read only published results of their approved children.
create or replace function ss_parent_results() returns jsonb language sql security definer stable set search_path=public as $$
  select coalesce(jsonb_agg(x.j order by x.at desc), '[]') from (
    select r.published_at as at, jsonb_build_object(
      'key', norm_id(s.login_id), 'student', s.name, 'class', c.name, 'session', r.session, 'term', r.term,
      'ca', split_part(m.period,'|',3), 'school', (select data from ss_school where id=1),
      'data', jsonb_build_object('comps', c.data->'comps', 'subjects', c.data->'subjects', 'teacher', c.data->'teacher', 'rsig', c.data->'rsig',
                                 'rem', jsonb_build_object(s.name, c.data->'rem'->s.name)),
      'rows', jsonb_agg(jsonb_build_object('student', s.name, 'subject', m.subject, 'comp', m.comp, 'value', m.value))) as j
    from ss_students s
    join ss_scores m on m.student_id = s.id
    join ss_classes c on c.id = m.class_id
    join ss_releases r on r.class_name = c.name and r.session = trim(split_part(m.period,'|',1)) and r.term = upper(trim(split_part(m.period,'|',2)))
    where is_parent() and s.active and norm_id(s.login_id) in (select my_children())
    group by s.id, c.id, r.class_name, r.session, r.term, r.published_at, m.period) x $$;
revoke all on function ss_parent_results() from public, anon;
grant execute on function ss_parent_results() to authenticated;
