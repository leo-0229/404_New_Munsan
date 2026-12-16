-- 과자 보상 · 도장 데스크 · 부스 여권
-- schema.sql, guestbook-name-only.sql, omok.sql을 적용한 뒤 SQL Editor에서 이 파일 전체를 한 번 실행합니다.
-- 여러 번 실행해도 안전합니다. 재고 수량은 처음 실행할 때만 넣고, 이후에는 도장 데스크 화면에서 바꿉니다.
begin;

-- 부스 여권: 얼굴(동물 그림) 하나. 자유 입력 한마디는 악용될 수 있어 두지 않습니다.
alter table booth.accounts add column if not exists avatar text check (char_length(avatar) <= 8);
alter table booth.accounts drop column if exists motto;
drop function if exists public.booth_passport(text,text,text);

-- 재방문: 마지막 활동 후 30분 넘게 지나 다시 로그인했거나, 방명록을 남기고 다시 온 사람
alter table booth.accounts add column if not exists last_seen_at timestamptz;
alter table booth.accounts add column if not exists revisit boolean not null default false;

create or replace function booth.session_seen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update booth.accounts set last_seen_at = new.seen_at where id = new.account_id;
  return new;
end $$;
create or replace function booth.session_started() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update booth.accounts a set
    revisit = a.revisit or coalesce(a.last_seen_at < now() - interval '30 minutes', false)
      or exists (select 1 from booth.guestbook g where g.account_id = a.id),
    last_seen_at = now()
  where a.id = new.account_id and not a.admin;
  return new;
end $$;
drop trigger if exists session_seen on booth.sessions;
create trigger session_seen after update of seen_at on booth.sessions
  for each row execute function booth.session_seen();
drop trigger if exists session_started on booth.sessions;
create trigger session_started before insert on booth.sessions
  for each row execute function booth.session_started();

-- 관리자 비밀번호 최소 길이를 12자에서 8자로 낮춥니다. 이미 배포된 booth_api의 해당 조건만 바꿉니다.
do $patch$
declare
  definition text := pg_get_functiondef('public.booth_api(text,jsonb,text)'::regprocedure);
begin
  if position('not between 12 and 64' in definition) > 0 then
    execute replace(definition,'not between 12 and 64','not between 8 and 64');
  end if;
end $patch$;

-- 계정별 체험 완료 (로그아웃해도 유지)
create table if not exists booth.progress (
  account_id uuid not null references booth.accounts on delete cascade,
  game_id text not null check (game_id in ('typing','flight','chance','quiz','stats','omok','tetris','hex')),
  completed_at timestamptz not null default now(),
  primary key (account_id, game_id)
);
alter table booth.progress enable row level security;
-- 이미 진행 중인 세션의 완료 기록을 계정으로 옮깁니다.
insert into booth.progress (account_id, game_id)
  select s.account_id, e.game_id from booth.experience_completions e
  join booth.sessions s on s.token_hash = e.session_key
  on conflict do nothing;

-- 과자 재고
create table if not exists booth.reward_items (
  item text primary key check (item in ('maichew','twix')),
  label text not null,
  stock integer not null check (stock between 0 and 100000)
);
alter table booth.reward_items enable row level security;
insert into booth.reward_items (item, label, stock) values ('maichew','마이쮸',600),('twix','트윅스',120)
  on conflict do nothing;

-- 받을 과자: complete(체험 5개 이수) → 마이쮸, typing_best/flight_best(부스 최고 기록 갱신) → 트윅스
create table if not exists booth.rewards (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references booth.accounts on delete cascade,
  kind text not null check (kind in ('complete','typing_best','flight_best')),
  item text not null references booth.reward_items,
  quantity integer not null default 1 check (quantity between 1 and 10),
  created_at timestamptz not null default now(),
  handed_at timestamptz,
  unique (account_id, kind)
);
create index if not exists rewards_created on booth.rewards (created_at desc);
alter table booth.rewards enable row level security;

-- 세션을 확인하고 계정을 돌려줍니다. 실패하면 null.
create or replace function booth.session_account(token text)
returns booth.accounts language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
begin
  if (public.booth_api('ping','{}'::jsonb,token)) ? 'error' then return null; end if;
  select a.* into visitor from booth.accounts a
    join booth.sessions s on s.account_id = a.id
    where s.token_hash = extensions.digest(token,'sha256');
  return visitor;
end $$;
revoke all on function booth.session_account(text) from public, anon, authenticated;

-- 재고가 남아 있으면 보상을 기록합니다. 기록하면 true.
create or replace function booth.grant_reward(person uuid, reward_kind text, reward_item text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  remaining integer;
begin
  perform pg_advisory_xact_lock(hashtext('booth-reward-stock'));
  if exists (select 1 from booth.rewards where account_id = person and kind = reward_kind) then return false; end if;
  select i.stock - coalesce((select sum(r.quantity) from booth.rewards r where r.item = i.item),0)
    into remaining from booth.reward_items i where i.item = reward_item;
  if coalesce(remaining,0) < 1 then return false; end if;
  insert into booth.rewards (account_id, kind, item) values (person, reward_kind, reward_item);
  return true;
end $$;
revoke all on function booth.grant_reward(uuid,text,text) from public, anon, authenticated;

create or replace function booth.rewards_of(person uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind',r.kind,'item',r.item,'label',i.label,
    'quantity',r.quantity,'handed_at',r.handed_at) order by r.created_at),'[]'::jsonb)
  from booth.rewards r join booth.reward_items i on i.item = r.item where r.account_id = person;
$$;
revoke all on function booth.rewards_of(uuid) from public, anon, authenticated;

-- 체험 완료: 세션 기록과 계정 기록을 함께 남기고, 5개째에 마이쮸를 기록합니다.
create or replace function public.booth_experience_complete(token text, game_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  done integer;
  granted boolean := false;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if game_id is null or game_id not in ('typing','flight','chance','quiz','stats','omok','tetris','hex') then
    return jsonb_build_object('error','알 수 없는 체험입니다.');
  end if;
  insert into booth.experience_completions (session_key, game_id)
    values (extensions.digest(token,'sha256'), game_id) on conflict do nothing;
  if visitor.admin then return jsonb_build_object('games',0); end if;
  insert into booth.progress (account_id, game_id) values (visitor.id, game_id) on conflict do nothing;
  select count(*) into done from booth.progress p where p.account_id = visitor.id;
  if done >= 5 and not visitor.revisit then granted := booth.grant_reward(visitor.id,'complete','maichew'); end if;
  return jsonb_build_object('games',done,'granted',granted,'revisit',visitor.revisit,'rewards',booth.rewards_of(visitor.id));
end $$;

-- 기록 저장: 부스 최고 기록을 넘으면 트윅스를 기록합니다. (타자는 정확도 85% 이상일 때만)
create or replace function public.booth_record(token text, game text, score integer, accuracy integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  previous integer;
  saved jsonb;
  best boolean := false;
  granted boolean := false;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  perform pg_advisory_xact_lock(hashtext('booth-best:' || coalesce(game,'')));
  select max(r.score) into previous from booth.records r join booth.accounts a on a.id = r.account_id
    where r.game = booth_record.game and not a.disabled and not a.admin;
  saved := public.booth_api('record',jsonb_build_object('game',game,'score',score,'accuracy',accuracy),token);
  if saved ? 'error' then return saved; end if;
  if not visitor.admin and game in ('typing','flight') and score > coalesce(previous,0)
     and (game = 'flight' or coalesce(accuracy,0) >= 85) then
    best := true;
    granted := booth.grant_reward(visitor.id, game || '_best', 'twix');
  end if;
  return jsonb_build_object('best',best,'granted',granted,'previous',previous);
end $$;

-- 내 여권: 완료한 체험, 받을 과자, 얼굴
create or replace function public.booth_me(token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  return jsonb_build_object(
    'games',coalesce((select jsonb_agg(p.game_id order by p.completed_at) from booth.progress p where p.account_id = visitor.id),'[]'::jsonb),
    'rewards',booth.rewards_of(visitor.id),
    'avatar',visitor.avatar,'revisit',visitor.revisit,'created_at',visitor.created_at);
end $$;

create or replace function public.booth_passport(token text, avatar text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  faces text[] := array['🐱','🐶','🐰','🦊','🐻','🐼','🐸','🐧','🦉','🐯','🐨','🐹'];
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if not (booth_passport.avatar = any(faces)) then
    return jsonb_build_object('error','여권 사진은 준비된 얼굴 중에서 골라 주세요.');
  end if;
  update booth.accounts set avatar = booth_passport.avatar where id = visitor.id;
  return '{}'::jsonb;
end $$;

-- 방명록: 계정 기준 체험 5개 이수 후
create or replace function public.booth_guest_sign(token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if visitor.admin then return jsonb_build_object('error','학생 계정으로 방명록을 남겨 주세요.'); end if;
  if (select count(*) from booth.progress p where p.account_id = visitor.id) < 5 then
    return jsonb_build_object('error','서로 다른 체험 다섯 개를 완료한 뒤 방명록을 남겨 주세요.');
  end if;
  insert into booth.guestbook (account_id, name) values (visitor.id, visitor.name);
  delete from booth.sessions where token_hash = extensions.digest(token,'sha256');
  return '{}'::jsonb;
end $$;

-- 랭킹 전광판: 로그인 없이 볼 수 있고, 이름은 가운데를 가립니다.
create or replace function public.booth_rank(game text, size integer default 10)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.place),'[]'::jsonb) from (
    select y.* from (
      select r.score,r.accuracy,a.avatar,
        case when char_length(a.name) <= 1 then a.name
             when char_length(a.name) = 2 then left(a.name,1) || '•'
             else left(a.name,1) || repeat('•',char_length(a.name)-2) || right(a.name,1) end as name,
        row_number() over (order by case when r.game = 'lotto' then r.score else -r.score end,
          r.accuracy desc nulls last, r.created_at, r.id) as place
      from booth.records r join booth.accounts a on a.id = r.account_id
      where r.game = booth_rank.game and not a.disabled and not a.admin) y
    where y.place <= least(greatest(coalesce(size,10),1),50)) x;
$$;
revoke all on function public.booth_rank(text,integer) from public, anon, authenticated;
grant execute on function public.booth_rank(text,integer) to anon;

-- 도장 데스크 (관리자 계정)
create or replace function public.booth_desk(token text, action text, args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  target uuid;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if not visitor.admin then return jsonb_build_object('error','관리자 계정으로 로그인해 주세요.'); end if;
  if action = 'hand' or action = 'unhand' then
    target := (args->>'id')::uuid;
    update booth.rewards set handed_at = case when action = 'hand' then now() end
      where account_id = target and (handed_at is null) = (action = 'hand');
    return '{}'::jsonb;
  elsif action = 'stock' then
    update booth.reward_items set stock = (args->>'stock')::integer where item = args->>'item';
    return '{}'::jsonb;
  elsif action = 'users' then
    return coalesce((select jsonb_agg(x order by x.student_no) from (
      select a.id,a.student_no,a.name,a.avatar,a.disabled,a.revisit,a.created_at,
        a.locked_until > now() as locked,
        exists (select 1 from booth.sessions s where s.account_id = a.id and s.expires_at > now()
          and s.seen_at > now() - interval '75 seconds') as online,
        (select count(*) from booth.progress p where p.account_id = a.id) as games,
        booth.rewards_of(a.id) as rewards
      from booth.accounts a where not a.admin) x),'[]'::jsonb);
  elsif action = 'records' then
    return coalesce((select jsonb_agg(x order by x.game, x.place) from (
      select r.id,r.game,r.score,r.accuracy,r.created_at,a.id as account_id,a.student_no,a.name,a.avatar,a.disabled,
        row_number() over (partition by r.game order by
          case when r.game = 'lotto' then r.score else -r.score end, r.accuracy desc nulls last, r.created_at, r.id) as place
      from booth.records r join booth.accounts a on a.id = r.account_id where not a.admin) x),'[]'::jsonb);
  elsif action <> 'summary' then
    return jsonb_build_object('error','지원하지 않는 요청입니다.');
  end if;
  return jsonb_build_object(
    'online',(select count(distinct s.account_id) from booth.sessions s join booth.accounts a on a.id = s.account_id
      where not a.disabled and not a.admin and s.expires_at > now() and s.seen_at > now() - interval '75 seconds'),
    'accounts',(select count(*) from booth.accounts where not admin),
    'playing',(select count(*) from (select p.account_id from booth.progress p group by p.account_id having count(*) < 5) x),
    'items',(select jsonb_agg(jsonb_build_object('item',i.item,'label',i.label,'stock',i.stock,
        'granted',coalesce((select sum(r.quantity) from booth.rewards r where r.item = i.item),0),
        'handed',coalesce((select sum(r.quantity) from booth.rewards r where r.item = i.item and r.handed_at is not null),0))
        order by i.item) from booth.reward_items i),
    'people',coalesce((select jsonb_agg(x order by x.pending desc, x.latest desc) from (
      select a.id,a.student_no,a.name,a.avatar,a.revisit,
        (select count(*) from booth.progress p where p.account_id = a.id) as games,
        bool_or(r.handed_at is null) as pending,
        max(r.created_at) as latest,
        booth.rewards_of(a.id) as rewards
      from booth.rewards r join booth.accounts a on a.id = r.account_id
      group by a.id) x),'[]'::jsonb));
exception
  when data_exception or integrity_constraint_violation then
    return jsonb_build_object('error','입력값을 확인하고 다시 시도하세요.');
end $$;

revoke all on function public.booth_experience_complete(text,text) from public, anon, authenticated;
grant execute on function public.booth_experience_complete(text,text) to anon;
revoke all on function public.booth_record(text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.booth_record(text,text,integer,integer) to anon;
revoke all on function public.booth_me(text) from public, anon, authenticated;
grant execute on function public.booth_me(text) to anon;
revoke all on function public.booth_passport(text,text) from public, anon, authenticated;
grant execute on function public.booth_passport(text,text) to anon;
revoke all on function public.booth_guest_sign(text) from public, anon, authenticated;
grant execute on function public.booth_guest_sign(text) to anon;
revoke all on function public.booth_desk(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.booth_desk(text,text,jsonb) to anon;
notify pgrst, 'reload schema';
commit;
