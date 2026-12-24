-- Award star checks (2026-12-24): prints each result as a notice, ends with ROLLBACK, keeps nothing. For a local database with
-- private.seed_accounts() run; not for the live one.
begin;
create or replace function pg_temp.act(n text, a text default 'aal2') returns void language plpgsql as $$ begin perform set_config('role','postgres',true); perform set_config('request.jwt.claims', json_build_object('sub',(select id from public.profiles where login=n),'role','authenticated','aal',a)::text,true); perform set_config('role','authenticated',true); end $$;
grant execute on function pg_temp.act(text, text) to authenticated;
create or replace function pg_temp.want(what text, ok boolean, q text) returns void language plpgsql as $$ declare got boolean := true; why text := ''; begin begin execute q; exception when others then got := false; why := sqlerrm; end; raise notice '% %: % %', case when got = ok then 'PASS' else 'FAIL' end, what, case when got then 'allowed' else 'refused' end, why; end $$;
create or replace function pg_temp.same(what text, got text, want text) returns void language plpgsql as $$ begin raise notice '% %: %', case when got is not distinct from want then 'PASS' else 'FAIL' end, what, got; end $$;
set local client_min_messages = notice;
delete from public.bonus_stars;
do $$ declare m date := date_trunc('month', now() at time zone 'Asia/Ulaanbaatar')::date; old date; good text := '{"silver":{"threshold":100,"amount":1},"diamond":{"threshold":300,"amount":3}}'; q text := 'select public.set_bonus_stars(%L, %L)'; begin
 old := date_trunc('year', m)::date;
 perform pg_temp.act('s1.menejer1'); perform pg_temp.want('manager sets the rule', false, format(q, m, good));
 perform pg_temp.want('manager writes the table', false, format('insert into public.bonus_stars(star, from_month, threshold) values (''gold'', %L, 1)', m));
 perform pg_temp.act('s1.zahiral'); perform pg_temp.want('branch director sets the rule', false, format(q, m, good));
 perform pg_temp.act('zahiral');
 perform pg_temp.want('gold not above silver', false, format(q, m, '{"silver":{"threshold":100},"gold":{"threshold":100}}'));
 perform pg_temp.want('negative bonus', false, format(q, m, '{"silver":{"threshold":100,"amount":-1}}'));
 perform pg_temp.want('no rule at all', false, format(q, m, null));
 perform pg_temp.want('last year', false, format(q, old - 1, good));
 perform pg_temp.want('first rule from January', true, format(q, old, good));
 perform pg_temp.want('changed from this month', true, format(q, m, '{"silver":{"threshold":200,"amount":2}}'));
 perform pg_temp.same('earlier months keep their rule', (select string_agg(star || threshold, ' ' order by threshold) from public.bonus_stars where from_month = old and threshold is not null), case when m = old then 'silver200' else 'silver100 diamond300' end);
 perform pg_temp.same('rows', (select count(*)::text from public.bonus_stars), case when m = old then '4' else '8' end);
 if m > old then perform pg_temp.want('past month again', false, format(q, old, good)); end if;
 perform pg_temp.act('s1.menejer1'); perform pg_temp.same('manager reads', (select (count(*) > 0)::text from public.bonus_stars), 'true');
 perform pg_temp.act('s1.bagsh1'); perform pg_temp.same('teacher reads nothing', (select count(*)::text from public.bonus_stars), '0');
 perform pg_temp.act('zahiral', 'aal1'); perform pg_temp.same('without the second step', (select count(*)::text from public.bonus_stars), '0');
end $$;
rollback;
