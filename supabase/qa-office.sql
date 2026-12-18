-- THE RISE · tests for the office internet rule and the AI daily limit. Runs as simulated signed-in people in one
-- transaction and ROLLS BACK: it always ends with an error that carries the report.
create temp table qa (n serial, check_name text, ok boolean, info text);
grant all on qa to authenticated, anon; grant usage on sequence qa_n_seq to authenticated, anon;
create or replace function public.qa_at(login_name text, ip text) returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where login = login_name), 'role', 'authenticated')::text, true);
  perform set_config('request.headers', case when ip is null then '{}' else json_build_object('cf-connecting-ip', ip, 'x-forwarded-for', '203.0.113.10')::text end, true);
  perform set_config('role', 'authenticated', true);
end $$;
delete from public.office_networks; delete from public.attendance where day = private.ub_today(); delete from public.ai_reads;

do $$
declare j jsonb; n int; net uuid;
begin
  perform public.qa_at('s1.menejer1', '198.51.100.7'); perform public.punch('in');
  insert into qa (check_name, ok) values ('no office registered: anyone punches', true);
  begin perform public.save_office_network(1::smallint); insert into qa (check_name, ok) values ('manager cannot register the office', false);
  exception when others then insert into qa (check_name, ok, info) values ('manager cannot register the office', true, sqlerrm); end;
  begin insert into public.office_networks (branch_id, net) values (1, '198.51.100.7/32'); insert into qa (check_name, ok) values ('table closed to writing', false);
  exception when others then insert into qa (check_name, ok) values ('table closed to writing', true); end;

  perform public.qa_at('s1.ahlah', null);
  begin perform public.save_office_network(1::smallint); insert into qa (check_name, ok) values ('unknown address not registered', false);
  exception when others then insert into qa (check_name, ok) values ('unknown address not registered', true); end;
  perform public.qa_at('s1.ahlah', '203.0.113.10');
  begin perform public.save_office_network(2::smallint); insert into qa (check_name, ok) values ('senior cannot register the other branch', false);
  exception when others then insert into qa (check_name, ok) values ('senior cannot register the other branch', true); end;
  perform public.save_office_network(1::smallint); select id into net from public.save_office_network(1::smallint);
  select count(*) into n from public.office_networks; insert into qa (check_name, ok) values ('senior registers own office once', n = 1);

  -- x-forwarded-for claims the office address in every request here; only cf-connecting-ip may count
  perform public.qa_at('s1.menejer2', '198.51.100.7'); j := public.office_status();
  insert into qa (check_name, ok, info) values ('outside is recognised', (j ->> 'required')::boolean and not (j ->> 'here')::boolean, j::text);
  begin perform public.punch('in'); insert into qa (check_name, ok) values ('arrival from outside refused', false);
  exception when others then insert into qa (check_name, ok, info) values ('arrival from outside refused', sqlerrm like 'Ажлын интернэтэд%', sqlerrm); end;
  select count(*) into n from public.office_networks; insert into qa (check_name, ok) values ('manager does not see addresses', n = 0);
  perform public.qa_at('s1.menejer2', null);
  begin perform public.punch('in'); insert into qa (check_name, ok) values ('unknown address refused', false); exception when others then insert into qa (check_name, ok) values ('unknown address refused', true); end;
  perform public.qa_at('s1.menejer2', '203.0.113.10'); perform public.punch('in');
  insert into qa (check_name, ok) values ('arrival from the office works', (public.office_status() ->> 'here')::boolean);
  perform public.qa_at('s1.menejer2', '198.51.100.7');
  begin perform public.punch('out'); insert into qa (check_name, ok) values ('departure from outside refused', false); exception when others then insert into qa (check_name, ok) values ('departure from outside refused', true); end;
  perform public.qa_at('s1.menejer2', '203.0.113.10'); perform public.punch('out'); insert into qa (check_name, ok) values ('departure from the office works', true);

  perform public.qa_at('s1.menejer2', '172.225.79.219'); j := public.office_status();
  insert into qa (check_name, ok, info) values ('relay is recognised', (j ->> 'relay')::boolean, j::text);
  begin perform public.punch('in'); insert into qa (check_name, ok) values ('relay arrival refused with help', false);
  exception when others then insert into qa (check_name, ok, info) values ('relay arrival refused with help', sqlerrm like '%Private Relay%', sqlerrm); end;
  perform public.qa_at('s1.ahlah', '172.225.79.219');
  begin perform public.save_office_network(1::smallint); insert into qa (check_name, ok) values ('relay address not registered', false);
  exception when others then insert into qa (check_name, ok, info) values ('relay address not registered', sqlerrm like '%Private Relay%', sqlerrm); end;
  perform public.qa_at('s1.ahlah', '2a02:26f7:b3c0:4000::1');
  begin perform public.save_office_network(1::smallint); insert into qa (check_name, ok) values ('IPv6 relay not registered', false);
  exception when others then insert into qa (check_name, ok) values ('IPv6 relay not registered', true); end;

  perform public.qa_at('s2.menejer1', '198.51.100.7'); perform public.punch('in'); insert into qa (check_name, ok) values ('branch without an office is not bound', true);
  perform public.qa_at('s1.bagsh1', '198.51.100.7'); insert into qa (check_name, ok) values ('teacher free until both branches register', not (public.office_status() ->> 'required')::boolean);
  perform public.qa_at('s2.ahlah', '2001:db8:1:2:aaaa::1'); perform public.save_office_network(2::smallint);
  begin perform public.delete_office_network(net); insert into qa (check_name, ok) values ('other branch cannot remove the office', false); exception when others then insert into qa (check_name, ok) values ('other branch cannot remove the office', true); end;
  perform public.qa_at('s1.bagsh1', '2001:db8:1:2:bbbb::9'); perform public.punch('in'); insert into qa (check_name, ok) values ('teacher punches in either office, IPv6 neighbour', (public.office_status() ->> 'required')::boolean);
  perform public.qa_at('zahiral', '198.51.100.7'); select count(*) into n from public.office_networks; insert into qa (check_name, ok) values ('general director sees both offices', n = 2);
  perform public.qa_at('s1.ahlah', '198.51.100.7'); perform public.delete_office_network(net);
  perform public.qa_at('s1.menejer3', '198.51.100.7'); perform public.punch('in'); insert into qa (check_name, ok) values ('removed office frees the branch', true);

  for n in 1..60 loop perform public.ai_read_start(); end loop; insert into qa (check_name, ok) values ('60 AI readings a day', true);
  begin perform public.ai_read_start(); insert into qa (check_name, ok) values ('61st AI reading refused', false); exception when others then insert into qa (check_name, ok) values ('61st AI reading refused', true); end;
  perform public.qa_at('s1.bagsh1', null);
  begin perform public.ai_read_start(); insert into qa (check_name, ok) values ('teacher has no AI reading', false); exception when others then insert into qa (check_name, ok) values ('teacher has no AI reading', true); end;
  begin perform 1 from public.ai_reads; insert into qa (check_name, ok) values ('AI counters are private', false); exception when others then insert into qa (check_name, ok) values ('AI counters are private', true); end;
  reset role; perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true);
  begin perform public.ai_read_start(); insert into qa (check_name, ok) values ('anon has no AI reading', false); exception when others then insert into qa (check_name, ok) values ('anon has no AI reading', true); end;
  begin perform public.office_status(); insert into qa (check_name, ok) values ('anon has no office status', false); exception when others then insert into qa (check_name, ok) values ('anon has no office status', true); end;
  reset role;
end $$;

do $$ begin raise exception E'QA REPORT (rolled back) % / % ok\n%', (select count(*) from qa where ok), (select count(*) from qa),
  (select coalesce(string_agg('FAIL ' || check_name || coalesce(' : ' || left(info, 120), ''), E'\n' order by n), 'all passed') from qa where not coalesce(ok, false)); end $$;
