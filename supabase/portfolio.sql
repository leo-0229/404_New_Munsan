-- 문정동 포트폴리오(별점·피드백) + 비트 러시 등록 + 이수 조건(필수 3개 포함 체험 6개)
-- schema.sql, guestbook-name-only.sql, omok.sql, rewards.sql, hex.sql을 적용한 뒤 SQL Editor에서 이 파일 전체를 한 번 실행합니다.
-- 여러 번 실행해도 안전합니다. rewards.sql을 다시 실행했다면 이 파일도 다시 실행해 주세요.
begin;

-- 1) 체험 목록에 portfolio, binary 추가
alter table booth.experience_completions drop constraint if exists experience_completions_game_id_check;
alter table booth.experience_completions add constraint experience_completions_game_id_check
  check (game_id in ('typing','flight','chance','quiz','stats','omok','tetris','hex','portfolio','binary','tictactoe','ten'));
alter table booth.progress drop constraint if exists progress_game_id_check;
alter table booth.progress add constraint progress_game_id_check
  check (game_id in ('typing','flight','chance','quiz','stats','omok','tetris','hex','portfolio','binary','tictactoe','ten'));

-- 2) 이수 조건: 서로 다른 체험 6개 이상 + 필수 체험 3개(typing, quiz, portfolio) 모두
create or replace function booth.is_complete(person uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) >= 6
     and count(*) filter (where p.game_id in ('typing','quiz','portfolio')) = 3
  from booth.progress p where p.account_id = person;
$$;
revoke all on function booth.is_complete(uuid) from public, anon, authenticated;

create or replace function public.booth_experience_complete(token text, game_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  done integer;
  granted boolean := false;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if game_id is null or game_id not in ('typing','flight','chance','quiz','stats','omok','tetris','hex','portfolio','binary') then
    return jsonb_build_object('error','알 수 없는 체험입니다.');
  end if;
  insert into booth.experience_completions (session_key, game_id)
    values (extensions.digest(token,'sha256'), game_id) on conflict do nothing;
  if visitor.admin then return jsonb_build_object('games',0); end if;
  insert into booth.progress (account_id, game_id) values (visitor.id, game_id) on conflict do nothing;
  select count(*) into done from booth.progress p where p.account_id = visitor.id;
  if booth.is_complete(visitor.id) and not visitor.revisit then
    granted := booth.grant_reward(visitor.id,'complete','maichew');
  end if;
  return jsonb_build_object('games',done,'granted',granted,'revisit',visitor.revisit,'rewards',booth.rewards_of(visitor.id));
end $$;

create or replace function public.booth_guest_sign(token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if visitor.admin then return jsonb_build_object('error','학생 계정으로 방명록을 남겨 주세요.'); end if;
  if not booth.is_complete(visitor.id) then
    return jsonb_build_object('error','필수 체험(타자 연습·AI 용어 퀴즈·문정동 포트폴리오)을 포함해 체험 여섯 개를 완료한 뒤 방명록을 남겨 주세요.');
  end if;
  insert into booth.guestbook (account_id, name) values (visitor.id, visitor.name);
  delete from booth.sessions where token_hash = extensions.digest(token,'sha256');
  return '{}'::jsonb;
end $$;

-- 도장 데스크의 '체험 중' 숫자도 새 이수 조건으로 셉니다.
do $patch$
declare
  definition text := pg_get_functiondef('public.booth_desk(text,text,jsonb)'::regprocedure);
  marker text := 'group by p.account_id having count(*) < 5) x)';
begin
  if position(marker in definition) > 0 then
    execute replace(definition,marker,'group by p.account_id having not booth.is_complete(p.account_id)) x)');
  end if;
end $patch$;

-- 3) 포트폴리오 별점·한 줄 피드백 (계정마다 포트폴리오당 하나, 다시 남기면 고쳐집니다)
create table if not exists booth.portfolio_feedback (
  account_id uuid not null references booth.accounts on delete cascade,
  portfolio_id text not null check (portfolio_id ~ '^[a-z0-9-]{1,40}$'),
  rating integer not null check (rating between 1 and 5),
  comment text not null check (comment = '' or char_length(comment) between 2 and 100),
  created_at timestamptz not null default now(),
  primary key (account_id, portfolio_id)
);
alter table booth.portfolio_feedback enable row level security;

create or replace function public.booth_portfolio(action text, args jsonb, token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  item text := args->>'id';
  score integer;
  note text;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if action = 'rate' then
    score := (args->>'rating')::integer;
    note := btrim(regexp_replace(coalesce(args->>'comment',''),'\s+',' ','g'));
    if item is null or item !~ '^[a-z0-9-]{1,40}$' then
      return jsonb_build_object('error','알 수 없는 포트폴리오입니다.');
    end if;
    if score is null or score not between 1 and 5 then
      return jsonb_build_object('error','별점을 1~5개 중에서 골라 주세요.');
    end if;
    if note <> '' and char_length(note) not between 2 and 100 then
      return jsonb_build_object('error','피드백을 2~100자로 적어 주세요.');
    end if;
    insert into booth.portfolio_feedback as f (account_id, portfolio_id, rating, comment)
      values (visitor.id, item, score, note)
      on conflict (account_id, portfolio_id) do update
        set rating = excluded.rating, comment = excluded.comment, created_at = now();
  elsif action = 'remove' then
    if not visitor.admin then return jsonb_build_object('error','관리자만 피드백을 지울 수 있어요.'); end if;
    delete from booth.portfolio_feedback f
      where f.portfolio_id = item and f.account_id = (args->>'account')::uuid;
  elsif action <> 'list' then
    return jsonb_build_object('error','지원하지 않는 포트폴리오 요청입니다.');
  end if;
  return jsonb_build_object(
    'stats',coalesce((select jsonb_agg(x) from (
        select f.portfolio_id as id, round(avg(f.rating),1) as average, count(*) as count
        from booth.portfolio_feedback f join booth.accounts a on a.id = f.account_id
        where not a.disabled and not a.admin
        group by f.portfolio_id) x),'[]'::jsonb),
    'mine',coalesce((select jsonb_agg(jsonb_build_object('id',f.portfolio_id,'rating',f.rating,'comment',f.comment))
        from booth.portfolio_feedback f where f.account_id = visitor.id),'[]'::jsonb),
    'comments',case when visitor.admin then coalesce((select jsonb_agg(jsonb_build_object(
          'portfolio_id',f.portfolio_id,'account_id',f.account_id,'student_no',a.student_no,'name',a.name,
          'rating',f.rating,'comment',f.comment,'created_at',f.created_at) order by f.created_at desc)
        from booth.portfolio_feedback f join booth.accounts a on a.id = f.account_id),'[]'::jsonb) end);
exception
  when data_exception or integrity_constraint_violation then
    return jsonb_build_object('error','요청 내용을 다시 확인해 주세요.');
end $$;

revoke all on function public.booth_portfolio(text,jsonb,text) from public, anon, authenticated;
grant execute on function public.booth_portfolio(text,jsonb,text) to anon;
notify pgrst,'reload schema';

commit;
