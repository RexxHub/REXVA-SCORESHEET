-- Run once in Supabase SQL Editor to round existing scores and all future score writes to two decimals.
create or replace function ss_round_score_value() returns trigger language plpgsql set search_path=public as $$
begin
  new.value := round(new.value, 2);
  return new;
end $$;

drop trigger if exists ss_scores_round_value on ss_scores;
create trigger ss_scores_round_value before insert or update of value on ss_scores
for each row execute function ss_round_score_value();

update ss_scores set value = round(value, 2)
where value <> round(value, 2);
