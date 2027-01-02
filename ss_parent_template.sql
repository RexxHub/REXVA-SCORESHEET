-- Run once. Admin-chosen result template and published annual results.
alter table ss_releases add column if not exists template text not null default 'orange' check (template in ('orange','alternate'));
create or replace function ss_parent_results() returns jsonb language sql security definer stable set search_path=public as $$
  select coalesce(jsonb_agg(x.j order by x.at desc), '[]') from (
    select r.published_at as at, jsonb_build_object(
      'key', norm_id(s.login_id), 'student', s.name, 'class', c.name, 'session', r.session, 'term', r.term, 'template', r.template,
      'ca', split_part(m.period,'|',3), 'school', (select data from ss_school where id=1),
      'data', jsonb_build_object('comps', c.data->'comps', 'subjects', c.data->'subjects', 'teacher', c.data->'teacher', 'rsig', c.data->'rsig',
                                 'rem', jsonb_build_object(s.name, c.data->'rem'->s.name)),
      'rows', jsonb_agg(jsonb_build_object('student', s.name, 'subject', m.subject, 'comp', m.comp, 'value', m.value, 'period', m.period))) as j
    from ss_students s
    join ss_scores m on m.student_id = s.id
    join ss_classes c on c.id = m.class_id
    join ss_releases r on r.class_name = c.name and r.session = trim(split_part(m.period,'|',1)) and (r.term = 'ANNUAL' or r.term = upper(trim(split_part(m.period,'|',2))))
    where is_parent() and s.active and norm_id(s.login_id) in (select my_children())
    group by s.id, c.id, r.class_name, r.session, r.term, r.published_at, r.template, m.period) x $$;
